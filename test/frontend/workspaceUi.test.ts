import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

function source(path: string) {
  return readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
}
const css = source('src/App.css');

test('palette previews and pre-render theme restoration cover the same set of variants', () => {
  const gallery = source('src/features/profile/components/ThemeSettings.tsx');
  const boot = source('index.html');
  const ids = Array.from(
    gallery.slice(gallery.indexOf('const variants')).matchAll(/id: '([^']+)'/g),
    (match) => match[1],
  );
  assert.equal(new Set(ids).size, 15);
  for (const id of ids) {
    assert.ok(boot.includes("'" + id + "'"));
    for (const mode of ['light', 'dark'])
      assert.ok(
        css.includes(`[data-theme='${mode}'][data-theme-variant='${id}']`),
      );
  }
  assert.match(gallery, /aria-pressed=\{selected\}/);
  assert.match(
    gallery,
    /data-theme=\{resolvedTheme\}\s+data-theme-variant=\{entry.id\}/,
  );
  assert.match(css, /\.palette-grid\s*\{[^}]*auto-fit[^}]*min\(7.5rem, 100%\)/);
  assert.match(
    source('src/app/useApplicationPreferences.ts'),
    /if \(!ready\) return;\s+setTheme/,
  );
  assert.match(
    source('src/app/useAppController.ts'),
    /current.settings === settings/,
  );
});

test('story tools share one insertion path across normal, touch and fullscreen editors', () => {
  const composer = source('src/features/chats/components/ChatComposer.tsx');
  const tools = source('src/features/chats/components/StoryToolsModal.tsx');
  assert.equal(composer.match(/storyActions.map/g)?.length, 3);
  assert.match(
    composer,
    /<StoryToolModal[\s\S]*?applyInsertion\([\s\S]*?insertSnippetText[\s\S]*?fullscreenTextAreaRef.current[\s\S]*?textAreaRef.current/,
  );
  assert.doesNotMatch(tools, /onSend|invokeBackend|localStorage/);
  assert.match(tools, /held.length === sceneParts.length/);
  assert.match(tools, /history.slice\(0, 4\)/);
  assert.match(tools, /dice-sizes grid grid-cols-4/);
  assert.match(tools, /min-h-11 w-full min-w-0/);
  assert.match(css, /\.dice-sizes > :last-child\s*\{\s*grid-column: span 2/);
});

test('the mobile composer, navigation and close button respect narrow viewports', () => {
  assert.match(
    css,
    /\.ui-modal-mobile-backdrop .modal__dialog\s*\{[^}]*safe-area-inset-left/,
  );
  assert.match(
    css,
    /\.ui-modal-mobile-backdrop .modal__close-trigger\s*\{[^}]*size-10/,
  );
  assert.match(
    css,
    /\.conversation-header button\[aria-label\]\s*\{[^}]*min-width: 40px/,
  );
  assert.match(css, /\.chat-composer textarea\s*\{[^}]*min-block-size: 3rem/);
  assert.match(
    css,
    /\.mobile-navigation__icon\s*\{[^}]*size-9[^}]*rounded-full/,
  );
  assert.match(css, /\.chat-sidebar\s*\{[^}]*container: chats/);
  assert.match(css, /\.page-orbit\s*\{[^}]*pointer-events-none/);
  assert.match(source('src/components/ui/OrbitArt.tsx'), /aria-hidden="true"/);
});

test('conversation navigation stays inside search, handles mounted rows and bounds large result sets', () => {
  const list = source('src/features/chats/components/MessageList.tsx');
  const modal = source('src/features/chats/components/ConversationIndex.tsx');
  assert.match(
    list,
    /role="search"[\s\S]*?closeFind\(\);\s*setIndexOpen\(true\)/,
  );
  assert.match(list, /indexOpen && viewActive/);
  assert.match(list, /scrollToMessageIndex\(position, message.id\)/);
  assert.match(
    list,
    /if \(mounted\) \{\s+pendingFindJumpRef.current = null;\s+mounted.scrollIntoView/,
  );
  assert.match(modal, /pageSize = 24/);
  assert.match(modal, /max-h-\[min\(54dvh,32rem\)\].*overflow-y-auto/);
  assert.match(modal, /aria-pressed=\{section === key\}/);
});

test('library actions, selection scope and per-provider activity stay connected to the active screen', () => {
  const router = source('src/app/AppScreenRouter.tsx');
  assert.match(
    router,
    /requestChatQuickCreate\(id\);\s+controller.navigate\('chats'\)/,
  );
  assert.match(
    source('src/features/galaxies/components/GalaxyCard.tsx'),
    /item.kind === 'character'[\s\S]*?onClick=\{onStartChat\}/,
  );
  const telescope = source('src/features/telescope/TelescopeScreen.tsx');
  assert.match(
    telescope,
    /visibleProviders.map\(\(provider\) => provider.id\)[\s\S]*?useContextSelection\(providerIds\)/,
  );
  assert.match(telescope, /aria-pressed=\{status === key\}/);
  assert.match(
    source('src/features/profile/ProfileScreen.tsx'),
    /<ProfileOverview\s+usage=\{scopedUsage\}/,
  );
  assert.match(
    source('src/features/profile/components/ProfileOverview.tsx'),
    /<ActivityCalendar usage=\{usage\}/,
  );
  assert.match(
    source('src/components/ui/MetricGrid.tsx'),
    /grid-cols-2 shrink-0 overflow-hidden/,
  );
  const calendar = source(
    'src/features/profile/components/ActivityCalendar.tsx',
  );
  assert.match(calendar, /timeZone: 'UTC'/);
  assert.match(calendar, /aria-label=\{describe\(point\)\}/);
  assert.match(calendar, /role="status"/);
});

test('chat rendering uses a shared search index and defers off-screen work', () => {
  assert.match(
    source('src/features/chats/components/ChatSidebar.tsx'),
    /searchChats\(collectionChats, messagesByChat, deferredQuery\)/,
  );
  const clock = source('src/i18n/useRelativeTime.ts');
  assert.match(clock, /document.hidden[\s\S]*?window.clearInterval/);
  assert.match(
    clock,
    /useSyncExternalStore\(subscribe, readLabel, readLabel\)/,
  );
  const router = source('src/app/AppScreenRouter.tsx');
  for (const screen of [
    'SettingsScreen',
    'GalaxiesScreen',
    'ProfileScreen',
    'TelescopeScreen',
    'SetupWizard',
  ])
    assert.ok(router.includes('const ' + screen + ' = lazy('));
  assert.match(
    source('src/components/layout/ApplicationFrame.tsx'),
    /<Suspense[\s\S]*?Spinner/,
  );
  const controller = source('src/app/useAppController.ts');
  assert.equal(controller.match(/frame.enqueue\(/g)?.length, 2);
  assert.equal(
    controller.match(/frame.finish\(\);\s+acceptingDeltas = false/g)?.length,
    4,
  );
});
