import { Alert, Button } from '@heroui/react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../../components/Icon';
import { UiModal } from '../../../components/ui/UiModal';
import { TooltipIconButton } from '../../../components/ui/TooltipIconButton';
import { copyChatText } from '../chatClipboard';
import {
  isReportedGenerationError,
  sanitizeGenerationDetail,
  type GenerationFailure,
} from '../generationFailures';
import { toast } from '../../../i18n/toast';
import { errorMessage } from '../../../lib/errors';

export function GenerationFailureNotice({
  failure,
  showPreview,
  onClosePreview,
  canRetry,
  onRetry,
  onDismiss,
  onSettings,
  providerName,
  model,
}: {
  failure: GenerationFailure;
  showPreview?: boolean;
  onClosePreview?: () => void;
  canRetry: boolean;
  onRetry?: () => Promise<void>;
  onDismiss: () => void;
  onSettings?: () => void;
  providerName?: string;
  model?: string;
}) {
  const { t } = useTranslation('chats');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const diagnostic = sanitizeGenerationDetail(
    [
      providerName && `${t('generationFailure.provider')}: ${providerName}`,
      model && `${t('generationFailure.model')}: ${model}`,
      failure.status && `HTTP ${failure.status}`,
      failure.key,
      failure.details,
    ]
      .filter(Boolean)
      .join('\n'),
  );
  const report = (error: unknown) => {
    if (!isReportedGenerationError(error))
      toast.danger(t('errors.chatActionFailed'), {
        description: errorMessage(error),
      });
  };
  const retry = async () => {
    if (inFlight.current || !canRetry || !onRetry) return;
    inFlight.current = true;
    setBusy(true);
    setDetailsOpen(false);
    try {
      await onRetry();
    } catch (error) {
      report(error);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  return (
    <>
      <span className="sr-only" role="alert">
        {t(`generationFailure.${failure.kind}.title`)}
      </span>
      <TooltipIconButton
        label={t(`generationFailure.${failure.kind}.title`)}
        variant="ghost"
        size="sm"
        className="size-10 min-w-10 shrink-0 text-danger"
        onPress={() => {
          onClosePreview?.();
          setDetailsOpen(true);
        }}
      >
        <Icon name="alert" className="size-5" />
      </TooltipIconButton>
      {showPreview ? (
        <div className="absolute inset-x-3 top-full z-30 mx-auto flex max-w-md items-start gap-1 rounded-xl border border-danger/30 bg-background p-2 shadow-lg">
          <button
            type="button"
            className="flex min-h-10 min-w-0 flex-1 items-start gap-2 rounded-lg p-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-focus"
            onClick={() => {
              onClosePreview?.();
              setDetailsOpen(true);
            }}
          >
            <Icon name="alert" className="mt-0.5 size-4 shrink-0 text-danger" />
            <span className="min-w-0 flex-1">
              <strong className="block wrap-anywhere text-sm text-danger">
                {t(`generationFailure.${failure.kind}.title`)}
              </strong>
              <span className="line-clamp-2 text-xs text-muted wrap-anywhere">
                {sanitizeGenerationDetail(failure.details)
                  .replace(/\s+/g, ' ')
                  .slice(0, 180) || t(`generationFailure.${failure.kind}.hint`)}
              </span>
            </span>
          </button>
          <TooltipIconButton
            label={t('generationFailure.dismiss')}
            variant="ghost"
            size="sm"
            className="size-10 shrink-0"
            onPress={() => onClosePreview?.()}
          >
            <Icon name="close" className="size-4" />
          </TooltipIconButton>
        </div>
      ) : null}
      <UiModal
        isOpen={detailsOpen}
        onOpenChange={setDetailsOpen}
        title={t(`generationFailure.${failure.kind}.title`)}
        description={t(`generationFailure.${failure.kind}.hint`)}
        footer={
          <>
            <Button variant="ghost" onPress={onDismiss}>
              {t('generationFailure.dismiss')}
            </Button>
            {onSettings ? (
              <Button
                variant="tertiary"
                onPress={() => {
                  setDetailsOpen(false);
                  onSettings();
                }}
              >
                {t('generationFailure.settings')}
              </Button>
            ) : null}
            {canRetry && onRetry ? (
              <Button
                variant="primary"
                className="w-full sm:w-auto"
                isPending={busy}
                onPress={() => void retry()}
              >
                <Icon name="refresh" className="size-4 shrink-0" />
                {t('generationFailure.retry')}
              </Button>
            ) : null}
          </>
        }
      >
        <div className="space-y-4">
          {canRetry && onRetry ? (
            <Alert status="danger" className="min-w-0">
              <Alert.Indicator />
              <Alert.Content className="min-w-0 flex-1">
                <Alert.Description className="wrap-anywhere">
                  {t('generationFailure.retryHint')}
                </Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}
          <details className="min-w-0 rounded-xl border border-separator p-3">
            <summary className="cursor-pointer rounded-sm text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-focus">
              {t('generationFailure.details')}
            </summary>
            <pre className="selectable mt-3 max-h-[40dvh] min-w-0 max-w-full overflow-y-auto whitespace-pre-wrap wrap-anywhere rounded-xl bg-default/40 p-3 text-xs">
              {diagnostic}
            </pre>
            <p className="mt-2 text-xs text-muted">
              {t('generationFailure.privacy')}
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3 min-h-10"
              onPress={() => void copyChatText(diagnostic).catch(report)}
            >
              <Icon name="copy" className="size-4" />
              {t('generationFailure.copy')}
            </Button>
          </details>
        </div>
      </UiModal>
    </>
  );
}
