export interface ExtractedUploadFile {
  file: File;
  relativePath?: string;
}

export function extractInputFiles(files: FileList | null): ExtractedUploadFile[] {
  if (!files || files.length === 0) return [];
  return Array.from(files).map((file) => {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
    return {
      file,
      relativePath: rel && rel.includes('/') ? rel : undefined,
    };
  });
}

function readAllDirectoryEntries(reader: any): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const all: any[] = [];
    const readNext = () => {
      reader.readEntries(
        (batch: any[]) => {
          if (!batch || batch.length === 0) {
            resolve(all);
          } else {
            all.push(...batch);
            readNext();
          }
        },
        (err: any) => reject(err)
      );
    };
    readNext();
  });
}

function fileFromEntry(entry: any): Promise<File> {
  return new Promise((resolve, reject) => {
    entry.file(resolve, reject);
  });
}

async function traverseEntry(entry: any, parentPath: string): Promise<ExtractedUploadFile[]> {
  if (!entry) return [];

  if (entry.isFile) {
    const file = await fileFromEntry(entry);
    const relativePath = parentPath ? `${parentPath}/${file.name}` : undefined;
    return [{ file, relativePath }];
  }

  if (entry.isDirectory) {
    const nextParent = parentPath ? `${parentPath}/${entry.name}` : entry.name;
    const reader = entry.createReader();
    const children = await readAllDirectoryEntries(reader);
    const results: ExtractedUploadFile[] = [];
    for (const child of children) {
      const nested = await traverseEntry(child, nextParent);
      results.push(...nested);
    }
    return results;
  }

  return [];
}

export async function extractDroppedEntries(dataTransfer: DataTransfer): Promise<ExtractedUploadFile[]> {
  const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];
  const entries = items
    .map((item) => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
    .filter(Boolean);

  if (entries.length === 0) {
    return extractInputFiles(dataTransfer.files);
  }

  const results: ExtractedUploadFile[] = [];
  for (const entry of entries) {
    const extracted = await traverseEntry(entry, '');
    results.push(...extracted);
  }
  return results;
}

export function getParentRelativeDir(relativePath?: string): string | null {
  if (!relativePath || !relativePath.includes('/')) return null;
  const parts = relativePath.split('/').slice(0, -1).filter(Boolean);
  return parts.length > 0 ? parts.join('/') : null;
}

export async function ensureFolderHierarchy(
  parentId: string | null | undefined,
  relativeDirs: string[],
  folderTokens: Record<string, string> = {}
): Promise<Record<string, string>> {
  const uniqueDirs = Array.from(new Set(relativeDirs.filter(Boolean)));
  if (uniqueDirs.length === 0) return {};

  const res = await fetch('/api/folders/ensure-path', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Folder-Tokens': JSON.stringify(folderTokens),
    },
    body: JSON.stringify({
      parentId: parentId || null,
      paths: uniqueDirs,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to prepare folders for upload');
  }

  return data.pathMap || {};
}
