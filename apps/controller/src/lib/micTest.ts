/** MicTester — getUserMedia permission test with a live level meter. */
export class MicTester {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private raf = 0;

  /** starts capture; calls cb with 0..1 level ~30x/s. Throws on denial. */
  async start(cb: (level: number) => void): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    src.connect(this.analyser);
    const buf = new Uint8Array(this.analyser.fftSize);

    const tick = () => {
      if (!this.analyser) return;
      this.analyser.getByteTimeDomainData(buf);
      let peak = 0;
      for (let i = 0; i < buf.length; i += 2) {
        const v = Math.abs(buf[i]! - 128) / 128;
        if (v > peak) peak = v;
      }
      cb(Math.min(1, peak * 2.5));
      this.raf = requestAnimationFrame(tick);
    };
    tick();
  }

  get running(): boolean {
    return !!this.stream;
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.analyser = null;
  }
}
