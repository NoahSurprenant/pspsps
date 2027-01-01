// A picture taken away keeps its graphics context, and the memory with it, until the browser collects the canvas, which a
// phone may not do before it has run out. Only for a canvas that is never drawn on again: its context does not come back.

export function releaseContext(canvas: HTMLCanvasElement): void {
  const context = canvas.getContext?.("webgl2") ?? canvas.getContext?.("webgl");
  context?.getExtension("WEBGL_lose_context")?.loseContext();
}
