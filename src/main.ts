import './ui/styles.css';
import { SkyLanceGame } from './game/game';
import { UIController } from './ui/ui';

const canvas = document.getElementById('renderCanvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;

let ui: UIController;
const game = new SkyLanceGame(canvas, {
  onHud: (hud) => ui?.updateHud(hud),
  onPerf: (perf) => ui?.updatePerf(perf),
  onPhase: (phase) => ui?.setPhase(phase),
  onSettings: (settings) => ui?.onSettings(settings),
  onLoadingText: (txt) => ui?.setLoadingText(txt),
});

ui = new UIController(uiRoot, game);
// Expose lightweight debug handle for automated Playwright verification
(window as unknown as { __SKY_LANCE__: SkyLanceGame }).__SKY_LANCE__ = game;

void game.init().catch((err) => {
  console.error('[sky-lance] Fatal startup error:', err);
  ui?.setLoadingText(`Startup error: ${err instanceof Error ? err.message : String(err)}`);
});
