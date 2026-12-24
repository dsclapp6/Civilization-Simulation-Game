// A cold visit needs settings, save presence and the menu. Defer the simulation,
// rendering, input, audio and panel graph until the player enters a campaign.
import type { AppRoot } from '../main';
import { AppHost } from './host';
import { h } from '../ui/core/dom';
import { effectiveScale, scaleRoot } from '../ui/core/scale';
import { goldDefs } from '../ui/core/ornament';
import { Tooltips } from '../ui/app/tooltips';
import { LoadingLayer } from '../ui/screens/loading';
import { MenuLayer, type MenuDeps } from '../ui/screens/menu';
import '../ui/styles';
import { MemorySaveStore } from '../sim/save-memory';
import { IdbSaveStore } from '../sim/save-idb';
import { SideSaveStore } from '../sim/save-side';
import { loadProfile, type SaveStore } from '../sim/save';

async function openStore(): Promise<SaveStore> {
  try {
    if (typeof indexedDB === 'undefined') throw new Error('no IndexedDB');
    const store = new IdbSaveStore();
    await store.loadProfile(); // opens the database; fails in some private windows
    return store;
  } catch (err) {
    console.warn('IndexedDB is not available: this run will not be saved', err);
    return new MemorySaveStore();
  }
}

export async function start(root: AppRoot): Promise<void> {
  const params = root.params;
  const store = await openStore();
  const profile = await loadProfile(store);
  const host = new AppHost({ store, profile, params, viewport: root.viewport, assaultStore: store instanceof IdbSaveStore ? new SideSaveStore(store, new IdbSaveStore('millennia-assault')) : undefined });
  if (params.has('autostart') || params.has('scenario') || params.has('load') || params.has('debug') || params.has('hud')) {
    return (await import('./game')).start(root, host);
  }

  const layer = h('div.mu-root');
  const tips = h('div.mu-layer');
  const tooltips = new Tooltips(layer, tips);
  const loading = new LoadingLayer();
  const resize = () => {
    const scale = effectiveScale(host.settings().uiScale, window.innerWidth, window.innerHeight);
    scaleRoot(layer, scale);
    tooltips.setScale(scale);
  };
  const back = (event: KeyboardEvent) => {
    if (!loading.visible && event.key === 'Escape' && menu.back()) event.preventDefault();
  };
  const play = async (request: 'continue' | { load: string; start?: string } | Parameters<MenuDeps['startRun']>[0]) => {
    if (loading.visible) return;
    menu.hide();
    loading.show({ label: 'Loading…' });
    try {
      // Fetch the large independent chunks together while the loading screen is up.
      const [game] = await Promise.all([import('./game'), import('./session'), import('../world/background')]);
      window.removeEventListener('keydown', back);
      window.removeEventListener('resize', resize);
      tooltips.dispose();
      layer.remove();
      await game.start(root, host, request);
    } catch (error) {
      // A stale HTML document may refer to an old bundle after a deployment.
      // Keep the saved campaign intact and let the player recover.
      if (layer.isConnected) {
        loading.hide();
        menu.open();
      }
      console.error(error);
      window.alert('Could not open the campaign. Reload the page and try again.');
    }
  };
  const menu = new MenuLayer({
    host, startRun: play, continueRun: () => { void play('continue'); }, loadGame: (id, start) => { void play({ load: id, start }); }, onSettingsChanged: resize,
  });
  layer.append(goldDefs(), menu.el, loading.el, tips);
  root.ui.append(layer);
  window.addEventListener('keydown', back);
  window.addEventListener('resize', resize);
  resize();
  menu.open();
  root.ready();
}
