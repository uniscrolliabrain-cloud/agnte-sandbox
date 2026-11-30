// Provider-side primitives only. Abort is a signal, not proof of process termination.
export class OutputBudget {
  private chunks: Buffer[] = [];
  private used = 0;
  private clipped = false;
  constructor(private readonly maxBytes = 131072) {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 131072) throw Error("INVALID_OUTPUT_LIMIT");
  }
  append(chunk: Uint8Array): void {
    const count = Math.min(chunk.byteLength, this.maxBytes - this.used);
    if (count < chunk.byteLength) this.clipped = true;
    if (count > 0) {
      this.chunks.push(Buffer.from(chunk.subarray(0,count)));
      this.used += count;
    }
  }
  snapshot(): {output:string; truncated:boolean} {
    // Invalid or incomplete UTF-8 can expand during decoding; trim by code point.
    let output = Buffer.concat(this.chunks,this.used).toString("utf8");
    let bytes = Buffer.byteLength(output);
    if (bytes > this.maxBytes) {
      const parts: string[] = [];
      bytes = 0;
      for (const cp of output) {
        const n = Buffer.byteLength(cp);
        if (bytes+n > this.maxBytes) break;
        parts.push(cp); bytes += n;
      }
      output = parts.join("");
      return {output,truncated:true};
    }
    return {output,truncated:this.clipped};
  }
}

export function executionDeadline(timeoutMs:number, parent?:AbortSignal) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 900000) throw Error("INVALID_TIMEOUT");
  const controller = new AbortController();
  const cancel = () => controller.abort(new Error("EXECUTION_CANCELLED"));
  if (parent?.aborted) cancel();
  else parent?.addEventListener("abort",cancel,{once:true});
  const timer = setTimeout(()=>controller.abort(new Error("EXECUTION_TIMEOUT")),timeoutMs);
  timer.unref();
  let disposed = false;
  return {
    signal:controller.signal,
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(timer);
      parent?.removeEventListener("abort",cancel);
    }
  };
}
