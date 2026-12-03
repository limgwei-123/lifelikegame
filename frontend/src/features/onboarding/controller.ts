import { tutorialSteps } from './steps';
export interface GuideStore { read(key: string): Promise<string | null>; write(key: string, value: string): Promise<void> }
export interface GuideState { ready: boolean; completed: boolean; open: boolean; step: number }
export class GuideController {
  readonly key: string;
  private state: GuideState = { ready: false, completed: false, open: false, step: 0 };
  private listeners = new Set<() => void>();
  private restored: Promise<void> | null = null;
  private writes: Promise<void> = Promise.resolve();
  private active = true;
  constructor(private readonly store: GuideStore, userId: string) { this.key = `lifelikegame_tutorial_v1_${userId}`; }
  getSnapshot = () => this.state;
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  activate = () => { this.active = true; };
  stop = () => { this.active = false; };
  private publish(state: GuideState) { if (this.active) { this.state = state; this.listeners.forEach(fn => fn()); } }
  restore = (): Promise<void> => {
    if (this.restored) return this.restored;
    this.restored = (async () => {
      let completed = false;
      try {
        const value = JSON.parse(await this.store.read(this.key) || 'null');
        completed = value?.completed === true;
      } catch { /* A blocked preference store must never block task creation. */ }
      this.publish({ ready: true, completed, open: !completed, step: 0 });
    })(); return this.restored;
  };
  openTutorial = () => {
    if (this.state.ready) this.publish({ ...this.state, open: true, step: 0 });
  };
  previous = () => {
    if (this.state.open) this.publish({ ...this.state, step: Math.max(0, this.state.step - 1) });
  };
  next = async () => {
    if (!this.state.open) return;
    if (this.state.step === tutorialSteps.length - 1) return this.close();
    this.publish({ ...this.state, step: this.state.step + 1 });
  };
  close = async (): Promise<void> => {
    await this.restore(); if (!this.active) return;
    this.publish({ ready: true, completed: true, open: false, step: 0 });
    const value = JSON.stringify({ completed: true });
    this.writes = this.writes.catch(() => {}).then(() => this.store.write(this.key, value)).catch(() => {});
    await this.writes;
  };
}
