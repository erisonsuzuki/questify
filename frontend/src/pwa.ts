export function installGuidance(userAgent: string, standalone: boolean): string {
  if (standalone) return "Questify está aberto no modo instalado.";
  if (/iPhone|iPad|iPod/i.test(userAgent)) {
    return "No Safari, abra Compartilhar e escolha Adicionar à Tela de Início, quando disponível.";
  }
  return "Se o navegador oferecer instalação, use a opção Instalar no menu ou na barra de endereço. Sem essa opção, continue pelo site.";
}

export async function registerWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator) || !globalThis.isSecureContext) return null;
  try {
    return await navigator.serviceWorker.register("/service-worker.js", { scope: "/" });
  } catch {
    return null;
  }
}
