import { STORAGE_KEY } from '../js/config.js';
import { runSmokeSuite } from './smoke-common.mjs';

await runSmokeSuite({
  expectedTitle: '学習ゲームテンプレート',
  storageKey: STORAGE_KEY,
  keyHelpCount: 2,
});
