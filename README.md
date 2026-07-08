# AeroRAG 🚀 - AI PDF Assistant & Vector Search Inspector

AeroRAG adalah aplikasi RAG (Retrieval-Augmented Generation) modern berbasis web yang memungkinkan Anda untuk mengunggah satu atau banyak dokumen PDF sekaligus, mengindeksnya ke dalam basis data vektor lokal, serta melakukan tanya jawab interaktif dengan visualisasi pencarian vektor secara langsung (*real-time*).

Aplikasi ini dirancang dengan antarmuka pengguna (*user interface*) premium bertema **Glassmorphism / Dark Mode** menggunakan Vanilla HTML, CSS, dan JavaScript di sisi frontend, serta ditenagai oleh **FastAPI** di sisi backend dengan dukungan multi-model LLM seperti **Gemini (default), OpenAI (ChatGPT), dan Grok (xAI)**.

---

## 🌟 Fitur Utama

1. **Multi-PDF Upload & Ingestion**:
   - Unggah satu atau beberapa file PDF sekaligus secara bersamaan.
   - Ekstraksi teks dari PDF menggunakan pustaka `pypdf`.
   - Pemotongan teks cerdas (*intelligent chunking*) dengan ukuran tumpang tindih (*overlap*) yang dapat disesuaikan untuk menjaga konteks kalimat.

2. **Pencarian Vektor Berkinerja Tinggi (FAISS)**:
   - Menggunakan model `models/gemini-embedding-001` dari Google Gemini untuk membuat embedding vektor dari setiap potongan teks secara cepat dan akurat.
   - Basis data vektor lokal bertenaga **FAISS** (`faiss-cpu`) untuk pencarian kemiripan kosinus (*cosine similarity search*) yang instan.

3. **Multi-LLM Provider Selector**:
   - Pilih dan ganti model AI yang menghasilkan jawaban langsung dari halaman obrolan.
   - Mendukung **Google Gemini** (`gemini-2.5-flash`), **OpenAI** (`gpt-4o-mini`), dan **Grok** (`grok-2-1212` / `grok-beta`).

4. **Vector Search Inspector (Panel Kanan)**:
   - Panel visualisasi khusus yang menampilkan potongan dokumen (*chunks*) yang paling relevan dengan pertanyaan Anda.
   - Menunjukkan skor kemiripan (*similarity score*), indeks chunk, serta nama file PDF asal sumber data untuk transparansi penuh.

5. **Pengaturan Kunci API Dinamis**:
   - Masukkan dan kelola API Key untuk Gemini, OpenAI, dan Grok langsung melalui panel pengaturan di browser.
   - API Key disimpan dengan aman secara lokal di browser (`localStorage`) Anda.

6. **Riwayat Diskusi Lokal**:
   - Simpan dan muat kembali riwayat obrolan Anda yang disimpan secara lokal, memudahkan kelanjutan sesi tanya jawab sebelumnya.

---

## 🛠️ Arsitektur Teknologi

```mermaid
graph TD
    A[Frontend: Glassmorphism Web UI] -->|Upload PDF| B(FastAPI Backend)
    A -->|Query Tanya Jawab| B
    B -->|Ekstraksi Teks| C(pypdf Reader)
    C -->|Teks Halaman| D(Chunking Engine)
    D -->|Kepingan Teks| E(Gemini Embeddings API)
    E -->|Vektor Embeeding| F(FAISS Vector Store)
    B -->|Cari Konteks Relevan| F
    F -->|Top-K Chunks Relevan| G(Prompt Assembler)
    G -->|Prompt + Konteks| H(LLM Generation API)
    H -->|Jawaban Terpilih| A
    
    subgraph LLM Generation
        H -.-> Gemini[Gemini 2.5 Flash]
        H -.-> OpenAI[GPT-4o-Mini]
        H -.-> Grok[Grok-2-1212]
    end
```

---

## 💻 Cara Instalasi & Menjalankan Proyek

### 1. Prasyarat
Pastikan Anda sudah menginstal:
- **Python 3.9** atau versi di atasnya
- **Git**

---

### 2. Setup Backend

1. Buka terminal/command prompt dan masuk ke direktori proyek `backend`:
   ```bash
   cd backend
   ```

2. Buat lingkungan virtual (*virtual environment*):
   ```bash
   python -m venv venv
   ```

3. Aktifkan lingkungan virtual:
   - **Windows (CMD/PowerShell)**:
     ```powershell
     .\venv\Scripts\activate
     ```
   - **Linux/macOS**:
     ```bash
     source venv/bin/activate
     ```

4. Instal semua dependensi Python yang diperlukan:
   ```bash
   pip install -r requirements.txt
   ```

5. Buat file `.env` di dalam folder `backend/` untuk konfigurasi server dan API Key default (Opsional jika Anda ingin mengaturnya langsung dari Frontend):
   ```ini
   PORT=8000
   HOST=127.0.0.1
   GEMINI_API_KEY=KUNCI_API_GEMINI_ANDA
   OPENAI_API_KEY=KUNCI_API_OPENAI_ANDA
   GROK_API_KEY=KUNCI_API_GROK_ANDA
   ```

6. Jalankan server FastAPI backend:
   ```bash
   python main.py
   ```
   Server backend akan berjalan di URL `http://127.0.0.1:8000`.

---

### 3. Setup Frontend

Aplikasi frontend dirancang tanpa dependensi build tools berat seperti Node.js atau bundler. Anda dapat membukanya dengan salah satu dari dua cara berikut:

#### Opsi A: Mengakses Melalui Backend FastAPI (Direkomendasikan)
Setelah menjalankan backend, buka peramban (*web browser*) Anda dan akses halaman web di alamat:
```
http://127.0.0.1:8000/
```
FastAPI secara otomatis melayani file frontend dari sub-folder `/app`.

#### Opsi B: Server Statis Lokal
Anda dapat melayani direktori `frontend` menggunakan server statis ringan seperti Live Server (VS Code Extension), Python HTTP server, atau Laragon:
```bash
cd frontend
python -m http.server 5500
```
Lalu buka `http://127.0.0.1:5500` di peramban Anda. Jangan lupa untuk mengatur alamat target API backend jika berbeda dari default.

---

## 📂 Struktur Direktori Proyek

```text
RAG/
│
├── backend/
│   ├── data/                 # Penyimpanan database FAISS & berkas upload (dibuat otomatis)
│   ├── .env                  # Variabel lingkungan dan API keys
│   ├── config.py             # Konfigurasi aplikasi backend
│   ├── main.py               # Entrypoint server FastAPI dan endpoint API
│   ├── rag_engine.py         # Logika RAG (Chunking, Embedding, FAISS, LLM Generation)
│   └── requirements.txt      # Daftar dependensi Python
│
├── frontend/
│   ├── app.js                # Logika frontend, interaksi DOM, & pemanggilan API
│   ├── index.html            # Kerangka UI AeroRAG (HTML5)
│   └── style.css             # Tema styling premium Glassmorphism (CSS3)
│
├── sample.pdf                # Contoh file dokumen PDF untuk uji coba
└── README.md                 # Dokumentasi proyek (File Ini)
```

---

## 🔌 API Endpoints (Dokumentasi Ringkas)

AeroRAG Backend menyediakan API HTTP RESTful berikut:

* **`GET /status`**: Mengambil status database vektor saat ini, termasuk daftar file PDF yang telah terindeks dan total chunk yang tersedia.
* **`POST /upload`**: Mengunggah berkas PDF, mengekstrak kontennya, memotongnya menjadi chunk, menghitung embedding, dan menyimpannya ke basis data FAISS.
* **`POST /query`**: Menerima pertanyaan pengguna, mencari potongan dokumen yang relevan di indeks FAISS, lalu memproses konteks tersebut melalui model LLM terpilih (Gemini/OpenAI/Grok) untuk memberikan respons.
* **`POST /clear`**: Menghapus seluruh dokumen yang terindeks dan menyetel ulang basis data vektor FAISS menjadi kosong.

---

## 📝 Konfigurasi Tambahan (RAG Hyperparameters)

Jika Anda ingin menyesuaikan performa pemisahan dokumen RAG, Anda dapat mengubah parameter di file `backend/config.py`:

* `CHUNK_SIZE` (Default: `1000` karakter): Panjang maksimal teks per potongan dokumen.
* `CHUNK_OVERLAP` (Default: `200` karakter): Panjang tumpang tindih antar potongan dokumen untuk mencegah hilangnya konteks di sela-sela pemisahan kalimat.

---

## 📝 Catatan Penggunaan API Key
Keamanan adalah prioritas utama. Semua kunci API yang dimasukkan melalui antarmuka pengaturan frontend disimpan di penyimpanan lokal browser Anda (`localStorage`). Backend AeroRAG hanya menggunakan kunci ini untuk sesi pemanggilan API eksternal dan tidak pernah menyimpannya secara permanen di server, kecuali jika Anda menyediakannya di file `.env` server.

---

# Dokumentasi
<img width="1893" height="804" alt="Screenshot 2026-07-06 082752" src="https://github.com/user-attachments/assets/7a2409b8-1305-487d-b237-465b7b541d7c" />


## 📄 Lisensi
Proyek ini didistribusikan di bawah lisensi MIT. Silakan gunakan, modifikasi, dan kembangkan secara bebas sesuai kebutuhan Anda!
