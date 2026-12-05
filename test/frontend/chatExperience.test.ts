import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const chatsScreenPath = new URL(
  '../../src/features/chats/ChatsScreen.tsx',
  import.meta.url,
);
const messageListPath = new URL(
  '../../src/features/chats/components/MessageList.tsx',
  import.meta.url,
);
const composerPath = new URL(
  '../../src/features/chats/components/ChatComposer.tsx',
  import.meta.url,
);
const routerPath = new URL(
  '../../src/app/AppScreenRouter.tsx',
  import.meta.url,
);
const controllerPath = new URL(
  '../../src/app/useAppController.ts',
  import.meta.url,
);
const setupModalPath = new URL(
  '../../src/features/chats/components/ChatSetupModal.tsx',
  import.meta.url,
);
const databasePath = new URL('../../src-tauri/src/db.rs', import.meta.url);
const chatConfigPath = new URL(
  '../../src/features/chats/chatConfig.ts',
  import.meta.url,
);

test('chat switching keeps one full-width canvas without a temporary skeleton', async () => {
  const [screen, list] = await Promise.all([
    readFile(chatsScreenPath, 'utf8'),
    readFile(messageListPath, 'utf8'),
  ]);

  assert.match(screen, /const canvasChat = activeChat/);
  assert.match(screen, /const storedCanvasMessages = activeChat/);
  assert.match(screen, /withGenerationPlaceholder\(storedCanvasMessages/);
  assert.doesNotMatch(screen, /canvasChatId/);
  assert.doesNotMatch(screen, /isCanvasSwitching/);
  assert.doesNotMatch(screen, /animate-pulse/);
  assert.doesNotMatch(screen, /aria-busy/);
  assert.match(list, /MESSAGE_VIRTUALIZATION_THRESHOLD/);
  assert.doesNotMatch(list, /richContentChatId/);
  assert.doesNotMatch(list, /setRichContentChatId/);
});

test('chat navigation survives restart while every opened chat resets to bottom', async () => {
  const [controller, list, screen] = await Promise.all([
    readFile(controllerPath, 'utf8'),
    readFile(messageListPath, 'utf8'),
    readFile(chatsScreenPath, 'utf8'),
  ]);
  const navigate = controller.match(
    /const navigate = useCallback\([\s\S]*?\n  \);/,
  )?.[0];

  assert.ok(navigate);
  assert.doesNotMatch(navigate, /closeChat\(/);
  assert.match(controller, /readChatNavigationState\(\)/);
  assert.match(
    controller,
    /startTransition\(\(\) => \{[\s\S]*setActiveChatId\(chatId\)/,
  );
  assert.match(
    controller,
    /saveChatNavigationState\(activeChatId, isChatOpen\)/,
  );
  assert.match(screen, /viewActive=\{!isSinglePane \|\| isChatOpen\}/);
  assert.match(list, /const chatChanged = previous\.chatId !== chatId/);
  assert.match(list, /const layoutChanged = previous\.wide !== wide/);
  assert.match(list, /lockScrollerToBottomDuringLayout/);
  assert.match(list, /scroller\.scrollTop = scroller\.scrollHeight/);
  assert.match(list, /Number\.POSITIVE_INFINITY/);
  assert.doesNotMatch(list, /saveChatScrollPosition/);
  assert.doesNotMatch(list, /readChatScrollPosition/);
  assert.doesNotMatch(list, /visibilitychange/);
  assert.doesNotMatch(list, /pagehide/);
});

test('clicking the active chat requests a smooth scroll to the bottom', async () => {
  const [screen, list] = await Promise.all([
    readFile(chatsScreenPath, 'utf8'),
    readFile(messageListPath, 'utf8'),
  ]);

  assert.match(screen, /chatId === activeChat\?\.id && isChatOpen/);
  assert.match(
    screen,
    /setScrollToBottomRequest\(\(current\) => \(\{\s*id: \(current\?\.id \?\? 0\) \+ 1,\s*mode: 'smooth',\s*\}\)\)/,
  );
  assert.match(screen, /onSelect=\{selectChat\}/);
  assert.match(list, /previousScrollToBottomRequestRef/);
  assert.match(list, /if \(!viewActive \|\| !scrollToBottomRequest\) return/);
  assert.match(
    list,
    /if \(scrollToBottomRequest\.mode === 'follow'\) \{\s*followLatestResponse\(\);\s*\} else \{\s*scrollToBottom\(\);\s*\}/,
  );
  assert.match(list, /behavior: smooth \? 'smooth' : 'auto'/);
});

test('printable keys focus the open chat composer without stealing shortcuts', async () => {
  const source = await readFile(composerPath, 'utf8');

  assert.match(source, /focusComposerForTyping/);
  assert.match(source, /event\.key\.length !== 1/);
  assert.match(source, /event\.getModifierState\('AltGraph'\)/);
  assert.match(source, /event\.metaKey/);
  assert.match(source, /event\.ctrlKey \|\| event\.altKey/);
  assert.match(
    source,
    /document\.querySelector\('\[aria-modal=\"true\"\], \[role=\"dialog\"\]'\)/,
  );
  assert.match(source, /target instanceof HTMLInputElement/);
  assert.match(source, /target instanceof HTMLTextAreaElement/);
  assert.match(source, /event\.preventDefault\(\)/);
  assert.match(
    source,
    /const nextDraft = `\$\{draftRef\.current\}\$\{event\.key\}`/,
  );
  assert.match(source, /setDraft\(nextDraft\)/);
  assert.match(source, /textArea\.focus\(\{ preventScroll: true \}\)/);
  assert.match(
    source,
    /currentTextArea\.setSelectionRange\([\s\S]*currentTextArea\.value\.length/,
  );
  assert.match(
    source,
    /window\.addEventListener\('keydown', focusComposerForTyping, true\)/,
  );
});

test('composer focus after send is configurable and independent from mobile opening autofocus', async () => {
  const [composer, screen, router, messageList] = await Promise.all([
    readFile(composerPath, 'utf8'),
    readFile(chatsScreenPath, 'utf8'),
    readFile(routerPath, 'utf8'),
    readFile(messageListPath, 'utf8'),
  ]);

  assert.match(
    router,
    /focusComposerAfterSend=\{snapshot\.settings\.focusComposerAfterSend\}/,
  );
  assert.match(screen, /focusAfterSend=\{focusComposerAfterSend\}/);
  assert.match(composer, /pendingFocusAfterSendRef/);
  assert.match(composer, /pendingFocusAfterSendRef\.current = focusAfterSend/);
  assert.match(
    composer,
    /if \(sending \|\| !pendingFocusAfterSendRef\.current/,
  );
  assert.match(
    composer,
    /if \(focusComposer\(\)\) pendingFocusAfterSendRef\.current = false/,
  );
  assert.match(screen, /focusAfterActionRequest=\{focusComposerRequest\}/);
  assert.match(
    messageList,
    /await action\(messageId\);\s*onGenerationComplete\(\)/,
  );
  assert.match(composer, /previousFocusAfterActionRequestRef/);
  assert.match(composer, /document\.activeElement === textArea/);
  assert.match(composer, /disabled=\{!provider\}/);
  assert.doesNotMatch(composer, /disabled=\{!provider \|\| sending\}/);
  assert.match(
    composer,
    /if \(draftRef\.current\) persistDraft\(chatId, draftRef\.current\)/,
  );
});

test('message lifecycle uses entrance, edit and exit presence animations', async () => {
  const [source, css] = await Promise.all([
    readFile(messageListPath, 'utf8'),
    readFile(new URL('../../src/App.css', import.meta.url), 'utf8'),
  ]);

  assert.match(source, /seenMessageIdsRef/);
  assert.match(source, /messageEntryTimersRef/);
  assert.match(source, /!previous\.ids\.has\(messageId\)/);
  assert.match(source, /enteringMessageIds\.has\(message\.id\)/);
  assert.match(source, /MESSAGE_ENTRY_ANIMATION_MS/);
  const keyframes = css.match(
    /@keyframes galactrix-message-enter \{[\s\S]*?\n\}/,
  )?.[0];
  assert.ok(keyframes);
  assert.match(keyframes, /transform: translate3d/);
  assert.match(css, /\.message-enter \{[\s\S]*will-change: opacity, transform/);
  assert.match(source, /const variantChanged =/);
  assert.match(source, /MOTION_EASING\.enter/);
  assert.match(source, /stageMessageExit/);
  assert.match(source, /await stageMessageExit\(\[messageId\]\)/);
  assert.match(source, /data-exiting=/);
  assert.match(css, /\.message-presence\[data-exiting='true'\]/);
  assert.match(css, /grid-template-rows: 0fr/);
});

test('new chats can start with an assistant greeting', async () => {
  const [modal, chatConfig, database] = await Promise.all([
    readFile(setupModalPath, 'utf8'),
    readFile(chatConfigPath, 'utf8'),
    readFile(databasePath, 'utf8'),
  ]);

  assert.match(chatConfig, /greetingMessage: ''/);
  assert.match(modal, /<TextArea[\s\S]*chat-greeting/);
  assert.match(modal, /greetingMessage: greetingMessage \|\| undefined/);
  assert.match(modal, /chat\s*\?\s*chatConfigFromChat\(chat\)/);
  assert.match(database, /input[\s\S]*greeting_message/);
  assert.match(database, /'assistant'/);
  assert.match(database, /message_variants/);
});

test('base model request preview includes the current conversation history', async () => {
  const [types, previewBuilder, modal, screen, backend] = await Promise.all([
    readFile(new URL('../../src/types.ts', import.meta.url), 'utf8'),
    readFile(
      new URL('../../src/features/chats/promptPreview.ts', import.meta.url),
      'utf8',
    ),
    readFile(
      new URL(
        '../../src/features/chats/components/ChatSetupModal.tsx',
        import.meta.url,
      ),
      'utf8',
    ),
    readFile(chatsScreenPath, 'utf8'),
    readFile(
      new URL('../../src-tauri/src/prompt_preview.rs', import.meta.url),
      'utf8',
    ),
  ]);

  assert.match(types, /conversationMessages: Message\[\]/);
  assert.match(previewBuilder, /conversationMessages/);
  assert.match(previewBuilder, /message\.remembered/);
  assert.match(modal, /messages\s*=\s*\[\]/);
  assert.match(screen, /messages=\{configMessages\}/);
  assert.match(backend, /input\s*\.conversation_messages/);
  assert.match(backend, /prompt\.push_str\("\[SYSTEM\]\\n"\)/);
  assert.match(backend, /"assistant" => "ASSISTANT"/);
});

test('optimistic messages keep stable ids through the backend commit', async () => {
  const [controller, frontendBackend, rustBackend, list] = await Promise.all([
    readFile(controllerPath, 'utf8'),
    readFile(new URL('../../src/lib/backend.ts', import.meta.url), 'utf8'),
    readFile(new URL('../../src-tauri/src/lib.rs', import.meta.url), 'utf8'),
    readFile(messageListPath, 'utf8'),
  ]);

  // Normal sends allocate an id; retries must keep the persisted user id.
  assert.match(
    controller,
    /const userMessageId = retry\?\.messageId \?\? createRuntimeId\(\)/,
  );
  assert.match(controller, /const assistantMessageId = createRuntimeId\(\)/);
  assert.match(controller, /reconcileChatMessages\(/);
  assert.match(frontendBackend, /userMessageId/);
  assert.match(frontendBackend, /assistantMessageId/);
  assert.match(rustBackend, /user_message_id: Option<String>/);
  assert.match(rustBackend, /assistant_message_id: Option<String>/);
  assert.match(list, /keepVirtualTailMounted/);
});

test('usage statistics refresh after generation and when opening profile', async () => {
  const [controller, frontendBackend, rustBackend] = await Promise.all([
    readFile(controllerPath, 'utf8'),
    readFile(new URL('../../src/lib/backend.ts', import.meta.url), 'utf8'),
    readFile(new URL('../../src-tauri/src/lib.rs', import.meta.url), 'utf8'),
  ]);

  assert.match(controller, /const refreshUsage = useCallback/);
  assert.match(controller, /activeTab !== 'profile'/);
  assert.match(controller, /await refreshUsage\(\)\.catch/);
  assert.match(frontendBackend, /get_usage_history/);
  assert.match(rustBackend, /fn get_usage_history/);
  assert.match(rustBackend, /get_usage_history,/);
});
