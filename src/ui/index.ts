// The DOM UI (wave 2): main menu, run start, HUD and every panel. Entry point for the app.
import './styles';
import { createUiApp } from './app/ui';
import type { CreateUI, GameUIExt } from './types';

export const createUI: CreateUI = (root, host): GameUIExt => createUiApp(root, host);

export type { GameUIExt } from './types';
