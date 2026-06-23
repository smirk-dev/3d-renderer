// ---------------------------------------------------------------------------
// Small browser file I/O helpers (open picker + save/download).
// Kept dependency-free; the File System Access API is used when available,
// otherwise we fall back to an <input type=file> / anchor-download.
// ---------------------------------------------------------------------------

export function pickFiles(accept: string, multiple = true): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = 'none';
    input.onchange = () => {
      resolve(input.files ? Array.from(input.files) : []);
      input.remove();
    };
    document.body.appendChild(input);
    input.click();
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
