const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

// Émis quand l'API répond 401 en cours d'utilisation (session expirée ou fermée
// par un administrateur) ; AuthContext l'écoute pour revenir à l'écran de connexion.
export const UNAUTHORIZED_EVENT = "univet:unauthorized";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function send(path: string, options: RequestInit = {}): Promise<Response> {
  const response = await fetch(`${API_URL}/api${path}`, {
    ...options,
    credentials: "include",
    // Un envoi de fichier (FormData) laisse le navigateur poser son en-tête multipart.
    headers: options.body instanceof FormData ? { ...options.headers } : { "Content-Type": "application/json", ...options.headers },
  });

  if (!response.ok) {
    let message = response.statusText;
    try {
      const data = await response.json();
      message = data.error ?? message;
    } catch {
      // pas de corps JSON exploitable
    }
    if (response.status === 401 && path !== "/auth/login") {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    throw new ApiError(response.status, message);
  }
  return response;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await send(path, options);
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export const api = {
  get: <T,>(path: string) => request<T>(path),
  post: <T,>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: body !== undefined ? JSON.stringify(body) : undefined }),
  patch: <T,>(path: string, body?: unknown) =>
    request<T>(path, { method: "PATCH", body: body !== undefined ? JSON.stringify(body) : undefined }),
  put: <T,>(path: string, body?: unknown) =>
    request<T>(path, { method: "PUT", body: body !== undefined ? JSON.stringify(body) : undefined }),
  delete: <T,>(path: string) => request<T>(path, { method: "DELETE" }),
  // Envoi multipart (fichiers joints).
  upload: <T,>(path: string, form: FormData) => request<T>(path, { method: "POST", body: form }),
  // Fichier renvoyé par l'API, pour l'afficher (aperçu d'un justificatif…).
  blob: async (path: string) => (await send(path)).blob(),
  // Fichier renvoyé par l'API (export CSV…), téléchargé sous ce nom.
  download: async (path: string, filename: string) => {
    const blob = await (await send(path)).blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },
};
