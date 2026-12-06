import { Label, ListBox, Select, Tabs } from '@heroui/react';
import { useMemo, useState } from 'react';
import { usageForProvider } from './usageStats';
import { AppTabList } from '../../components/ui/AppTabList';
import { PageHeader } from '../../components/ui/PageHeader';
import { useSwipeableTabs } from '../../hooks/useSwipeableTabs';
import type {
  AppSettings,
  BudgetStatus,
  GalaxyItem,
  GalaxyItemInput,
  Provider,
  UsagePoint,
} from '../../types';
import { BudgetsPanel } from './components/BudgetsPanel';
import { IdentitySettings } from './components/IdentitySettings';
import { ProfileOverview } from './components/ProfileOverview';
import { UsageTimeline } from './components/UsageTimeline';
import { useTranslation } from 'react-i18next';

type ProfileSection =
  'overview' | 'tokens' | 'requests' | 'budgets' | 'identities';

const profileSections: readonly ProfileSection[] = [
  'overview',
  'tokens',
  'requests',
  'budgets',
  'identities',
];

export function ProfileScreen({
  usage,
  settings,
  galaxyItems,
  providers,
  chatCount,
  messageCount,
  providerCount,
  onGetBudgetStatus,
  onChangeSettings,
  onSaveGalaxyItem,
}: {
  usage: UsagePoint[];
  settings: AppSettings;
  galaxyItems: GalaxyItem[];
  providers: Provider[];
  chatCount: number;
  messageCount: number;
  providerCount: number;
  onGetBudgetStatus: () => Promise<BudgetStatus[]>;
  onChangeSettings: (settings: AppSettings) => Promise<boolean>;
  onSaveGalaxyItem: (item: GalaxyItemInput) => Promise<void>;
}) {
  const { t } = useTranslation('profile');
  const [section, setSection] = useState<ProfileSection>('overview');
  const [usageScope, setUsageScope] = useState('all');
  const usageOptions = useMemo(() => {
    const ids = new Set(
      usage.flatMap((point) =>
        point.byProvider?.length
          ? point.byProvider.map((entry) => entry.providerId ?? null)
          : point.tokens || point.requests
            ? [null]
            : [],
      ),
    );
    const options = providers.map((provider) => ({
      id: `provider:${provider.id}`,
      label: provider.name,
      providerId: provider.id as string | null,
    }));
    for (const id of ids) {
      if (id === null)
        options.push({
          id: 'unknown',
          label: t('usageScope.unknown'),
          providerId: null,
        });
      else if (!providers.some((provider) => provider.id === id))
        options.push({
          id: `provider:${id}`,
          label: t('usageScope.deleted', { id }),
          providerId: id,
        });
    }
    return options;
  }, [providers, t, usage]);
  const selectedScope = usageOptions.find((option) => option.id === usageScope);
  const scopedUsage = useMemo(
    () => usageForProvider(usage, selectedScope?.providerId),
    [usage, selectedScope],
  );
  const swipeRef = useSwipeableTabs({
    keys: profileSections,
    selectedKey: section,
    onSelectionChange: setSection,
  });

  return (
    <div ref={swipeRef} className="page-scroll app-screen-enter flex-1">
      <div className="page-container">
        <PageHeader
          title={t('profileScreen.profile')}
          description={t('profileScreen.activityAndChatIdentities')}
        />

        <Tabs
          selectedKey={section}
          onSelectionChange={(key) => setSection(String(key) as ProfileSection)}
          className="w-full"
        >
          <AppTabList
            label={t('profileScreen.profileSections')}
            items={[
              {
                id: 'overview',
                label: t('profileScreen.overview'),
                icon: 'profile',
              },
              {
                id: 'tokens',
                label: t('profileScreen.tokens'),
                icon: 'database',
              },
              {
                id: 'requests',
                label: t('profileScreen.requests'),
                icon: 'send',
              },
              {
                id: 'budgets',
                label: t('profileScreen.budgets'),
                icon: 'shield',
              },
              {
                id: 'identities',
                label: t('profileScreen.identities'),
                icon: 'user',
              },
            ]}
          />

          {section === 'overview' ||
          section === 'tokens' ||
          section === 'requests' ? (
            <div className="mt-3 flex w-full min-w-0 flex-col gap-1.5 sm:max-w-sm">
              <Select
                fullWidth
                variant="secondary"
                value={selectedScope?.id ?? 'all'}
                onChange={(key) =>
                  setUsageScope(
                    key == null || Array.isArray(key) ? 'all' : String(key),
                  )
                }
              >
                <Label>{t('usageScope.label')}</Label>
                <Select.Trigger className="min-w-0">
                  <Select.Value className="min-w-0 flex-1 truncate" />
                  <Select.Indicator className="shrink-0" />
                </Select.Trigger>
                <Select.Popover>
                  <ListBox>
                    <ListBox.Item id="all" textValue={t('usageScope.all')}>
                      {t('usageScope.all')}
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                    {usageOptions.map((option) => (
                      <ListBox.Item
                        key={option.id}
                        id={option.id}
                        textValue={option.label}
                      >
                        <span className="min-w-0 flex-1 truncate">
                          {option.label}
                        </span>
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                    ))}
                  </ListBox>
                </Select.Popover>
              </Select>
            </div>
          ) : null}
          <Tabs.Panel id="overview" className="pt-5 sm:pt-6">
            <ProfileOverview
              usage={scopedUsage}
              chatCount={chatCount}
              messageCount={messageCount}
              providerCount={providerCount}
              galaxyItems={galaxyItems}
            />
          </Tabs.Panel>
          <Tabs.Panel id="tokens" className="pt-5 sm:pt-6">
            <UsageTimeline usage={scopedUsage} metric="tokens" />
          </Tabs.Panel>
          <Tabs.Panel id="requests" className="pt-5 sm:pt-6">
            <UsageTimeline usage={scopedUsage} metric="requests" />
          </Tabs.Panel>
          <Tabs.Panel id="budgets" className="pt-5 sm:pt-6">
            <BudgetsPanel
              usage={usage}
              settings={settings}
              providers={providers}
              onGetStatus={onGetBudgetStatus}
              onChangeSettings={onChangeSettings}
            />
          </Tabs.Panel>
          <Tabs.Panel id="identities" className="pt-5 sm:pt-6">
            <IdentitySettings
              settings={settings}
              galaxyItems={galaxyItems}
              onChangeSettings={onChangeSettings}
              onSaveGalaxyItem={onSaveGalaxyItem}
            />
          </Tabs.Panel>
        </Tabs>
      </div>
    </div>
  );
}
