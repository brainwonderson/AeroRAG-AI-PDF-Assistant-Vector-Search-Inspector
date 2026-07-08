import time
import shutil
import logging
from pathlib import Path
from fastapi import FastAPI, UploadFile, File, Header, HTTPException, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
import json

from config import UPLOAD_DIR, INDEX_PATH, GEMINI_API_KEY, HOST, PORT
import rag_engine

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("main")

app = FastAPI(title="PDF RAG API", description="FastAPI RAG server using FAISS and Gemini")

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Helper function to get API Key
def get_api_key(x_gemini_api_key: str = Header(None)) -> str:
    # Use key from header, fallback to environment key
    key = x_gemini_api_key or GEMINI_API_KEY
    if not key:
        raise HTTPException(
            status_code=400,
            detail="Gemini API Key is missing. Please provide it in the X-Gemini-API-Key header or set it in the backend .env file."
        )
    return key

@app.get("/status")
async def get_status():
    """Get the current RAG index status including active files."""
    faiss_path = INDEX_PATH / "faiss.index"
    metadata_path = INDEX_PATH / "metadata.json"
    
    if not faiss_path.exists() or not metadata_path.exists():
        return {
            "status": "empty",
            "message": "Belum ada dokumen yang diindeks.",
            "files": [],
            "chunk_count": 0
        }
        
    try:
        with open(metadata_path, "r", encoding="utf-8") as f:
            metadata = json.load(f)
        
        # Support migration of old metadata formats
        if "files" in metadata:
            files_list = metadata["files"]
        else:
            files_list = [{
                "filename": metadata.get("filename", "Unknown PDF"),
                "chunk_count": len(metadata.get("chunks", []))
            }]
            
        return {
            "status": "ready",
            "message": "Indeks vektor termuat dan siap untuk pencarian.",
            "files": files_list,
            "chunk_count": len(metadata.get("chunks", []))
        }
    except Exception as e:
        logger.error(f"Error loading index status: {e}")
        return {
            "status": "error",
            "message": f"Gagal membaca indeks: {str(e)}",
            "files": [],
            "chunk_count": 0
        }

@app.post("/clear")
async def clear_index():
    """Clear the FAISS vector index and metadata to reset the database."""
    try:
        # Delete FAISS directory contents
        if INDEX_PATH.exists():
            shutil.rmtree(INDEX_PATH)
            INDEX_PATH.mkdir(parents=True, exist_ok=True)
            
        # Delete Uploaded files directory contents
        if UPLOAD_DIR.exists():
            shutil.rmtree(UPLOAD_DIR)
            UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
            
        return {
            "status": "success",
            "message": "Semua dokumen dan basis data vektor berhasil dikosongkan."
        }
    except Exception as e:
        logger.exception("Error clearing RAG database")
        raise HTTPException(status_code=500, detail=f"Gagal mengosongkan basis data: {str(e)}")

@app.post("/upload")
async def upload_pdf(
    file: UploadFile = File(...),
    x_gemini_api_key: str = Header(None)
):
    """Upload a PDF, extract text, chunk it, compute embeddings, and append/save to FAISS index."""
    start_time = time.time()
    
    if not file.filename.endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Hanya mendukung file format PDF.")
        
    api_key = get_api_key(x_gemini_api_key)
    
    # Save uploaded file
    file_path = UPLOAD_DIR / file.filename
    try:
        with file_path.open("wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
    except Exception as e:
        logger.error(f"Failed to save upload file: {e}")
        raise HTTPException(status_code=500, detail=f"Gagal menyimpan file PDF: {str(e)}")
        
    try:
        # 1. Extract text from PDF
        text = rag_engine.extract_text_from_pdf(file_path)
        if not text.strip():
            raise HTTPException(status_code=400, detail="PDF yang diunggah tidak memiliki teks yang terbaca.")
            
        # 2. Chunk text
        chunks = rag_engine.chunk_text(text)
        if not chunks:
            raise HTTPException(status_code=400, detail="Gagal membuat potongan teks (chunking) dari PDF.")
            
        # 3. Create embeddings
        embeddings = rag_engine.get_embeddings_gemini(chunks, api_key)
        
        # 4. Save/Append to FAISS
        rag_engine.save_to_faiss(chunks, embeddings, file.filename, INDEX_PATH)
        
        processing_time = time.time() - start_time
        return {
            "status": "success",
            "message": f"Berhasil memproses dan mengindeks '{file.filename}'",
            "filename": file.filename,
            "chunk_count": len(chunks),
            "processing_time_seconds": round(processing_time, 2)
        }
        
    except Exception as e:
        logger.exception("Error during PDF processing")
        # Remove partial file if failed
        if file_path.exists():
            file_path.unlink()
        raise HTTPException(status_code=500, detail=f"Error saat memproses PDF: {str(e)}")

@app.post("/query")
async def query_rag(
    query: str = Body(..., embed=True),
    top_k: int = Body(5, embed=True),
    llm_provider: str = Body("gemini", embed=True),
    x_gemini_api_key: str = Header(None),
    x_openai_api_key: str = Header(None),
    x_grok_api_key: str = Header(None)
):
    """Retrieve top_k matching chunks and get generative answer from Gemini, OpenAI, or Grok."""
    if not query.strip():
        raise HTTPException(status_code=400, detail="Query cannot be empty.")
        
    # We always need the Gemini Key to perform FAISS vector similarity search (as chunks are embedded via Gemini)
    embedding_api_key = get_api_key(x_gemini_api_key)
    
    faiss_path = INDEX_PATH / "faiss.index"
    if not faiss_path.exists():
        raise HTTPException(status_code=400, detail="Belum ada dokumen yang diindeks. Harap unggah berkas PDF terlebih dahulu.")
        
    # Resolve the API key for LLM generation
    from config import OPENAI_API_KEY, GROK_API_KEY
    if llm_provider == "openai":
        gen_api_key = x_openai_api_key or OPENAI_API_KEY
        if not gen_api_key:
            raise HTTPException(
                status_code=400,
                detail="API Key OpenAI (ChatGPT) kosong. Masukkan kunci Anda di panel Pengaturan (ikon gear)."
            )
    elif llm_provider == "grok":
        gen_api_key = x_grok_api_key or GROK_API_KEY
        if not gen_api_key:
            raise HTTPException(
                status_code=400,
                detail="API Key Grok (xAI) kosong. Masukkan kunci Anda di panel Pengaturan (ikon gear)."
            )
    else:
        # Default to Gemini
        gen_api_key = embedding_api_key
        
    try:
        # 1. Retrieve matching chunks (using Gemini embeddings key)
        retrieved_chunks = rag_engine.retrieve_similar_chunks(query, INDEX_PATH, embedding_api_key, top_k)
        
        # 2. Generate answer (using resolved generation key)
        answer = rag_engine.generate_answer(query, retrieved_chunks, llm_provider, gen_api_key)
        
        return {
            "query": query,
            "answer": answer,
            "llm_provider": llm_provider,
            "retrieved_chunks": retrieved_chunks
        }
    except Exception as e:
        logger.exception("Error during querying")
        raise HTTPException(status_code=500, detail=f"Gagal memproses pencarian dan jawaban: {str(e)}")

# Mount frontend directory to serve UI statically (if accessed via backend server)
FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
if FRONTEND_DIR.exists():
    app.mount("/app", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
    
@app.get("/")
async def redirect_to_app():
    """Redirect API root to the frontend application page if it exists."""
    index_html = FRONTEND_DIR / "index.html"
    if index_html.exists():
        return FileResponse(str(index_html))
    return {"message": "PDF RAG API is running. Serve the frontend folder or go to /app to access it."}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host=HOST, port=PORT, reload=True)
