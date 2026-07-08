import os
import json
import logging
from pathlib import Path
import numpy as np
from pypdf import PdfReader
import faiss
import google.generativeai as genai

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("rag_engine")

def extract_text_from_pdf(file_path: Path) -> str:
    """Extract raw text from a PDF file."""
    logger.info(f"Extracting text from PDF: {file_path}")
    if not file_path.exists():
        raise FileNotFoundError(f"File not found: {file_path}")
    
    reader = PdfReader(file_path)
    text_content = []
    
    for i, page in enumerate(reader.pages):
        page_text = page.extract_text()
        if page_text:
            text_content.append(page_text)
            
    full_text = "\n\n".join(text_content)
    logger.info(f"Extracted {len(full_text)} characters from PDF.")
    return full_text

def chunk_text(text: str, chunk_size: int = 1000, chunk_overlap: int = 200) -> list[str]:
    """Split text into overlapping chunks of rough chunk_size characters."""
    logger.info(f"Chunking text: size={chunk_size}, overlap={chunk_overlap}")
    if not text:
        return []
    
    chunks = []
    start = 0
    text_len = len(text)
    
    while start < text_len:
        end = min(start + chunk_size, text_len)
        
        # If we are not at the end of the text, try to find a natural boundary (newline or space)
        if end < text_len:
            # Look back up to 10% of chunk_size for a newline
            lookback = int(chunk_size * 0.1)
            boundary = text.rfind('\n', end - lookback, end)
            if boundary != -1:
                end = boundary + 1
            else:
                boundary = text.rfind(' ', end - lookback, end)
                if boundary != -1:
                    end = boundary + 1
                    
        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
            
        start += chunk_size - chunk_overlap
        # Avoid infinite loop if overlap is larger than size
        if chunk_size <= chunk_overlap:
            start = end
            
    logger.info(f"Created {len(chunks)} chunks.")
    return chunks

def get_embeddings_gemini(texts: list[str], api_key: str) -> np.ndarray:
    """Get embeddings from Gemini API for a list of texts."""
    logger.info(f"Generating embeddings for {len(texts)} chunks using Gemini API.")
    genai.configure(api_key=api_key)
    
    # Process in batches of 50 to avoid API limits
    batch_size = 50
    embeddings_list = []
    
    for i in range(0, len(texts), batch_size):
        batch = texts[i:i + batch_size]
        try:
            result = genai.embed_content(
                model="models/gemini-embedding-001",
                content=batch,
                task_type="retrieval_document"
            )
            embeddings_list.extend(result['embedding'])
        except Exception as e:
            logger.error(f"Error fetching embeddings from Gemini: {e}")
            raise e
            
    # Convert to float32 numpy array
    embeddings = np.array(embeddings_list, dtype=np.float32)
    
    # Normalize embeddings for Cosine Similarity (IndexFlatIP)
    norms = np.linalg.norm(embeddings, axis=1, keepdims=True)
    # Avoid division by zero
    norms[norms == 0] = 1.0
    normalized_embeddings = embeddings / norms
    
    return normalized_embeddings

def save_to_faiss(chunks: list[str], embeddings: np.ndarray, filename: str, index_dir: Path):
    """Save chunks metadata and build/save or append to the FAISS index."""
    logger.info(f"Saving {len(chunks)} vectors from '{filename}' to FAISS index at {index_dir}")
    index_dir.mkdir(parents=True, exist_ok=True)
    
    faiss_path = index_dir / "faiss.index"
    metadata_path = index_dir / "metadata.json"
    
    dimension = embeddings.shape[1]
    
    # Load existing FAISS index and metadata if they exist
    if faiss_path.exists() and metadata_path.exists():
        try:
            index = faiss.read_index(str(faiss_path))
            with open(metadata_path, "r", encoding="utf-8") as f:
                metadata = json.load(f)
                
            # If metadata is in the old single-file format, migrate it
            if "files" not in metadata:
                old_chunks = metadata.get("chunks", [])
                old_filename = metadata.get("filename", "Unknown PDF")
                metadata = {
                    "files": [{"filename": old_filename, "chunk_count": len(old_chunks)}],
                    "chunks": old_chunks,
                    "chunk_sources": [0] * len(old_chunks)
                }
                
            # Check if this file is already indexed (avoid duplicates)
            if any(f["filename"] == filename for f in metadata.get("files", [])):
                logger.info(f"File '{filename}' is already indexed. Skipping indexing.")
                return
                
            # Append new embeddings
            index.add(embeddings)
            
            # Update metadata
            file_idx = len(metadata["files"])
            metadata["files"].append({
                "filename": filename,
                "chunk_count": len(chunks)
            })
            metadata["chunks"].extend(chunks)
            metadata["chunk_sources"].extend([file_idx] * len(chunks))
            
        except Exception as e:
            logger.error(f"Error loading existing index, recreating. Error: {e}")
            index = faiss.IndexFlatIP(dimension)
            index.add(embeddings)
            metadata = {
                "files": [{"filename": filename, "chunk_count": len(chunks)}],
                "chunks": chunks,
                "chunk_sources": [0] * len(chunks)
            }
    else:
        # Create fresh index and metadata
        index = faiss.IndexFlatIP(dimension)
        index.add(embeddings)
        metadata = {
            "files": [{"filename": filename, "chunk_count": len(chunks)}],
            "chunks": chunks,
            "chunk_sources": [0] * len(chunks)
        }
    
    # Write FAISS index
    faiss.write_index(index, str(faiss_path))
    
    # Save text chunks metadata
    with open(metadata_path, "w", encoding="utf-8") as f:
        json.dump(metadata, f, ensure_ascii=False, indent=2)
        
    logger.info("FAISS index and metadata updated successfully.")

def retrieve_similar_chunks(query: str, index_dir: Path, api_key: str, top_k: int = 5) -> list[dict]:
    """Embed the query and retrieve top_k matching chunks from the FAISS index."""
    logger.info(f"Retrieving top {top_k} chunks for query: '{query}'")
    
    faiss_path = index_dir / "faiss.index"
    metadata_path = index_dir / "metadata.json"
    
    if not faiss_path.exists() or not metadata_path.exists():
        logger.warning("FAISS index or metadata not found. RAG database is empty.")
        return []
        
    # Get query embedding
    genai.configure(api_key=api_key)
    try:
        result = genai.embed_content(
            model="models/gemini-embedding-001",
            content=query,
            task_type="retrieval_query"
        )
        query_embedding = np.array(result['embedding'], dtype=np.float32)
    except Exception as e:
        logger.error(f"Error fetching query embedding: {e}")
        raise e
        
    # Normalize query embedding
    norm = np.linalg.norm(query_embedding)
    if norm > 0:
        query_embedding = query_embedding / norm
        
    # Search index
    index = faiss.read_index(str(faiss_path))
    
    # FAISS expects a 2D array
    query_embedding_2d = np.expand_dims(query_embedding, axis=0)
    scores, indices = index.search(query_embedding_2d, top_k)
    
    # Load chunks and metadata
    with open(metadata_path, "r", encoding="utf-8") as f:
        metadata = json.load(f)
    chunks = metadata.get("chunks", [])
    chunk_sources = metadata.get("chunk_sources", [])
    files = metadata.get("files", [])
    
    results = []
    for score, idx in zip(scores[0], indices[0]):
        # FAISS returns -1 for empty search slots
        if idx != -1 and idx < len(chunks):
            # Resolve source filename
            filename = "Unknown PDF"
            if chunk_sources and idx < len(chunk_sources):
                file_idx = chunk_sources[idx]
                if file_idx < len(files):
                    filename = files[file_idx]["filename"]
            elif "filename" in metadata: # Support old metadata fallback
                filename = metadata["filename"]
                
            results.append({
                "chunk": chunks[idx],
                "score": float(score),
                "index": int(idx),
                "filename": filename
            })
            
    return results

def generate_answer(query: str, retrieved_chunks: list[dict], provider: str, api_key: str) -> str:
    """Generate final answer using the selected LLM provider based on the retrieved chunks."""
    logger.info(f"Generating final answer from LLM provider: {provider}")
    
    if not retrieved_chunks:
        return "Saya tidak menemukan dokumen atau informasi yang relevan dalam database vektor untuk menjawab pertanyaan Anda."
        
    # Format the context
    context_text = ""
    for i, item in enumerate(retrieved_chunks):
        context_text += f"Document Chunk #{i+1} (Source: {item['filename']}, Relevance: {item['score']:.4f}):\n{item['chunk']}\n\n"
        
    # Define system prompt
    prompt = f"""Anda adalah asisten AI pintar yang menjawab pertanyaan pengguna berdasarkan konteks dokumen yang diberikan di bawah ini.
Konteks dokumen di bawah ini diekstrak dari PDF yang diunggah pengguna.

Aturan Penting:
1. Jawablah pertanyaan pengguna HANYA menggunakan informasi dari konteks dokumen yang diberikan.
2. Jika jawaban tidak ditemukan dalam konteks dokumen, katakan secara jujur bahwa informasi tersebut tidak ada di dalam dokumen. Jangan membuat jawaban palsu.
3. Jawab dalam bahasa yang sama dengan pertanyaan pengguna secara sopan, jelas, dan akurat.

Konteks Dokumen:
-------------------
{context_text}
-------------------

Pertanyaan: {query}

Jawaban Anda:"""

    if provider == "openai":
        import requests
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json"
        }
        payload = {
            "model": "gpt-4o-mini",
            "messages": [
                {"role": "system", "content": "Jawablah pertanyaan hanya menggunakan dokumen konteks yang diberikan."},
                {"role": "user", "content": prompt}
            ],
            "temperature": 0.3
        }
        try:
            response = requests.post("https://api.openai.com/v1/chat/completions", json=payload, headers=headers, timeout=60)
            if response.status_code == 200:
                return response.json()["choices"][0]["message"]["content"]
            else:
                logger.error(f"OpenAI error response: {response.text}")
                error_msg = response.text
                try:
                    error_msg = response.json().get('error', {}).get('message', response.text)
                except:
                    pass
                return f"Gagal membuat jawaban dari OpenAI (ChatGPT): {response.status_code} - {error_msg}"
        except Exception as e:
            logger.error(f"Error calling OpenAI API: {e}")
            return f"Error menghubungi OpenAI API: {str(e)}"
            
    elif provider == "grok":
        import requests
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json"
        }
        payload = {
            "model": "grok-2-1212",
            "messages": [
                {"role": "system", "content": "Jawablah pertanyaan hanya menggunakan dokumen konteks yang diberikan."},
                {"role": "user", "content": prompt}
            ],
            "temperature": 0.3
        }
        try:
            response = requests.post("https://api.x.ai/v1/chat/completions", json=payload, headers=headers, timeout=60)
            if response.status_code == 200:
                return response.json()["choices"][0]["message"]["content"]
            elif response.status_code == 404 or "model_not_found" in response.text:
                # Fallback to grok-beta if grok-2-1212 is not available
                logger.info("Grok model grok-2-1212 not found. Retrying with grok-beta...")
                payload["model"] = "grok-beta"
                response = requests.post("https://api.x.ai/v1/chat/completions", json=payload, headers=headers, timeout=60)
                if response.status_code == 200:
                    return response.json()["choices"][0]["message"]["content"]
            
            logger.error(f"Grok error response: {response.text}")
            error_msg = response.text
            try:
                error_msg = response.json().get('error', {}).get('message', response.text)
            except:
                pass
            return f"Gagal membuat jawaban dari Grok (xAI): {response.status_code} - {error_msg}"
        except Exception as e:
            logger.error(f"Error calling Grok API: {e}")
            return f"Error menghubungi Grok API: {str(e)}"
            
    else:  # Defaults to "gemini"
        genai.configure(api_key=api_key)
        try:
            model = genai.GenerativeModel("gemini-2.5-flash")
            response = model.generate_content(prompt)
            return response.text
        except Exception as e:
            logger.error(f"Error generating content with Gemini model: {e}")
            return f"Gagal membuat jawaban dari Gemini: {str(e)}"
