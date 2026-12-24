// A saved game that stands beside the player's own (the ready-made castle assault: app/assault.ts): its run is kept in a store of its
// own, so neither can overwrite the other, while the profile (settings, Legacy gold, records) is the one profile of the player.
import type { SaveBatch, SaveStore } from './save';

export class SideSaveStore implements SaveStore {
  constructor(private readonly main: SaveStore, private readonly own: SaveStore) {}
  loadProfile(): Promise<string | null> { return this.main.loadProfile(); }
  saveProfile(json: string): Promise<void> { return this.main.saveProfile(json); }
  loadRun(): Promise<Record<string, string> | null> { return this.own.loadRun(); }
  commitRun(batch: SaveBatch): Promise<void> { return this.own.commitRun(batch); }
  clearRun(): Promise<void> { return this.own.clearRun(); }
  async runExists(): Promise<boolean> { return this.own.runExists ? this.own.runExists() : !!(await this.own.loadRun())?.meta; }
}
