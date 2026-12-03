import { CODE_PATTERN } from './challenges';

/**
 * The page behind an invite link (`/c/K7QX2M`), shared through WhatsApp, iMessage and the like. It
 * opens the app at the challenge (brainbrawl://challenge/CODE) and shows the code, in case the app
 * is not installed yet or the phone does not open it. Universal Links / App Links can come later.
 */
export function inviteLinkPage(rawCode: string) {
  const code = rawCode.trim().toUpperCase();
  if (!CODE_PATTERN.test(code)) return null;
  const deepLink = `brainbrawl://challenge/${code}`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Brain Brawlers challenge</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #10131A; color: #F3EFE2;
    font-family: -apple-system, system-ui, sans-serif; text-align: center; padding: 24px; box-sizing: border-box; }
  main { max-width: 420px; }
  h1 { font-size: 28px; margin: 0 0 8px; }
  .code { font: 700 44px/1.2 ui-monospace, Menlo, monospace; letter-spacing: 8px; color: #EEFA36; border: 2px solid #EEFA36; padding: 14px; margin: 20px 0; }
  a.open { display: block; background: #EEFA36; color: #15151F; font-weight: 800; text-decoration: none; padding: 16px; font-size: 18px; }
  p { color: #B3BBC7; line-height: 1.5; }
</style></head>
<body><main>
  <h1>You have been challenged!</h1>
  <p>Brain Brawlers: a live trivia duel.</p>
  <div class="code">${code}</div>
  <a class="open" href="${deepLink}">Open in Brain Brawlers</a>
  <p>If the game does not open, open Brain Brawlers, go to Friend Challenge and enter the code above.</p>
</main>
<script>setTimeout(function () { window.location.href = ${JSON.stringify(deepLink)}; }, 300);</script>
</body></html>`;
}
