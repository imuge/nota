export type SaveOutcome = 'saved' | 'conflict';
export type SaveState = 'dirty' | 'saving' | 'saved' | 'conflict' | 'error';

export interface AutosaveOptions {
  delayMs: number;
  save: () => Promise<SaveOutcome>;
  onState: (state: SaveState) => void;
}

export class Autosave {
  private state: SaveState = 'saved';
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private inFlight: Promise<void> | null = null;

  constructor(private readonly options: AutosaveOptions) {}

  schedule(): void {
    this.dirty = true;
    if (this.state === 'conflict') return;
    this.setState('dirty');
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.run();
    }, this.options.delayMs);
  }

  async whenIdle(): Promise<void> {
    this.clearTimer();
    if (this.inFlight) await this.inFlight;
  }

  async flush(): Promise<void> {
    this.clearTimer();
    if (this.inFlight) {
      await this.inFlight;
    }
    if (this.dirty && this.state !== 'conflict') {
      await this.run();
    }
  }

  cancel(): void {
    this.clearTimer();
    this.dirty = false;
  }

  markSaved(): void {
    this.clearTimer();
    this.dirty = false;
    this.setState('saved');
  }

  getState(): SaveState {
    return this.state;
  }

  private setState(state: SaveState): void {
    this.state = state;
    this.options.onState(state);
  }

  private clearTimer(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  private run(): Promise<void> {
    if (this.inFlight) return this.inFlight;
    const loop = async (): Promise<void> => {
      while (this.dirty) {
        this.dirty = false;
        this.setState('saving');
        try {
          const outcome = await this.options.save();
          if (outcome === 'conflict') {
            this.dirty = true;
            this.clearTimer();
            this.setState('conflict');
            return;
          }
          if (this.dirty) {
            this.setState('dirty');
            continue;
          }
          this.setState('saved');
          return;
        } catch {
          this.dirty = true;
          this.clearTimer();
          this.setState('error');
          return;
        }
      }
    };
    this.inFlight = loop().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }
}
