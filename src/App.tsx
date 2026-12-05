import './App.css';
import { useEffect, useLayoutEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { AppScreenRouter } from './app/AppScreenRouter';
import { AppError } from './components/layout/AppError';
import { ApplicationFrame } from './components/layout/ApplicationFrame';
import { useAppController } from './app/useAppController';

function App() {
  const controller = useAppController();
  const [chatMaximized, setChatMaximized] = useState(false);

  useEffect(() => {
    if (controller.activeTab !== 'chats') setChatMaximized(false);
  }, [controller.activeTab]);

  // Publish the committed frame's phase to Android, including retry and timeout.
  useLayoutEffect(() => {
    document.documentElement.dataset.startupPhase = controller.startupPhase;
  }, [controller.startupPhase]);

  const frame = (children: ReactNode) => (
    <ApplicationFrame
      activeTab={controller.activeTab}
      chatMaximized={chatMaximized}
      settings={controller.snapshot.settings}
      chats={controller.snapshot.chats}
      generationJobs={controller.generationJobs}
      loading={controller.loading}
      notice={controller.notice}
      mobileNavigationVisible={
        controller.activeTab !== 'chats' || !controller.isChatOpen
      }
      onNavigate={controller.navigate}
      onOpenChat={controller.openChat}
      onCancelGeneration={controller.cancelGenerationJob}
      onCloseNotice={() => controller.setNotice('')}
      onSettingsPreview={controller.previewSettings}
      onSettingsCommit={(settings) => void controller.saveSettings(settings)}
    >
      {children}
    </ApplicationFrame>
  );

  if (controller.fatalError) {
    return frame(
      <AppError
        message={controller.fatalError}
        onRetry={() => void controller.boot()}
      />,
    );
  }

  return frame(
    !controller.loading ? (
      <AppScreenRouter
        controller={controller}
        chatMaximized={chatMaximized}
        onChatMaximizedChange={setChatMaximized}
      />
    ) : null,
  );
}

export default App;
