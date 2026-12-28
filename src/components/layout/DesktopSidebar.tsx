import { Button, Chip } from '@heroui/react';
import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  primaryNavigationItems,
  settingsNavigationItem,
  type NavigationItem,
} from '../../app/navigation';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import type { TabId } from '../../types';
import { Icon } from '../Icon';
import { OrbitArt } from '../ui/OrbitArt';
import { AppAvatar } from '../ui/AppAvatar';
import { AppTooltip } from '../ui/AppTooltip';

export const DESKTOP_SIDEBAR_COLLAPSED_WIDTH = 56;

type SidebarButtonProps = {
  item: NavigationItem;
  active: boolean;
  compact: boolean;
  count?: number;
  profileName: string;
  profileAvatar?: string;
  onPress: () => void;
};

const sidebarButtonClass =
  'h-10 w-full min-w-0 shrink-0 justify-start gap-3 overflow-hidden px-3 transition-[gap,padding,background-color,color] duration-(--motion-standard) ease-(--motion-ease) motion-reduce:transition-none group-data-[collapsed=true]/sidebar:gap-0 group-data-[collapsed=true]/sidebar:px-2 ring-0! ring-transparent!';

function SidebarText({ children }: { children: ReactNode }) {
  return (
    <span className="max-w-[16rem] min-w-0 flex-1 truncate translate-x-0 overflow-hidden whitespace-nowrap text-left text-sm font-medium opacity-100 transition-[max-width,opacity,transform] duration-(--motion-standard) ease-(--motion-ease) group-data-[collapsed=true]/sidebar:max-w-0 group-data-[collapsed=true]/sidebar:-translate-x-1 group-data-[collapsed=true]/sidebar:opacity-0 group-data-[collapsed=false]/sidebar:delay-(--motion-instant)">
      {children}
    </span>
  );
}

function SidebarButton({
  item,
  active,
  compact,
  count,
  profileName,
  profileAvatar,
  onPress,
}: SidebarButtonProps) {
  const { t } = useTranslation('common');
  const label = t(item.labelKey);
  const button = (
    <Button
      size="lg"
      fullWidth
      variant={active ? 'secondary' : 'ghost'}
      className={`${sidebarButtonClass}`}
      aria-current={active ? 'page' : undefined}
      aria-label={label}
      onPress={onPress}
    >
      <span className="grid size-6 shrink-0 place-items-center">
        {item.id === 'profile' ? (
          <AppAvatar
            src={profileAvatar}
            name={profileName}
            className="size-5"
          />
        ) : (
          <Icon name={item.icon} className="size-5 shrink-0" />
        )}
      </span>
      <SidebarText>{label}</SidebarText>
      {!compact && count && count > 0 ? (
        <Chip
          size="sm"
          variant="soft"
          className="max-w-14 ml-auto shrink-0 overflow-hidden bg-transparent opacity-100 transition-[max-width,opacity,transform] duration-(--motion-standard) ease-(--motion-ease) group-data-[collapsed=true]/sidebar:max-w-0 group-data-[collapsed=true]/sidebar:translate-x-1 group-data-[collapsed=true]/sidebar:opacity-0 group-data-[collapsed=false]/sidebar:delay-(--motion-instant)"
        >
          {count}
        </Chip>
      ) : null}
    </Button>
  );

  return (
    <div className="h-10 w-full overflow-hidden">
      <AppTooltip
        content={label}
        placement="right"
        disabled={!compact}
        triggerClassName="block size-full overflow-hidden"
      >
        {button}
      </AppTooltip>
    </div>
  );
}

export function DesktopSidebar({
  activeTab,
  chatCount,
  profileName,
  profileAvatar,
  width,
  collapsed,
  resizing,
  onNavigate,
  onToggleCollapsed,
}: {
  activeTab: TabId;
  chatCount: number;
  profileName: string;
  profileAvatar?: string;
  width: number;
  collapsed: boolean;
  resizing: boolean;
  onNavigate: (tab: TabId) => void;
  onToggleCollapsed: () => void;
}) {
  const { t } = useTranslation('common');
  const forcedCompact = useMediaQuery('(max-width: 920px)');
  const compact = collapsed || forcedCompact;
  const animateWidth = !resizing || compact;
  const collapseLabel = collapsed
    ? t('desktopSidebar.expandSidebar')
    : t('desktopSidebar.collapseSidebar');

  return (
    <aside
      className={`desktop-sidebar group/sidebar relative isolate flex h-full shrink-0 transform-gpu flex-col overflow-hidden bg-background contain-[layout_paint] after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-separator motion-reduce:transition-none ${
        animateWidth
          ? 'transition-[width] duration-(--motion-slow) ease-(--motion-ease)'
          : 'transition-none'
      } ${compact ? 'w-14' : ''}`}
      style={compact ? undefined : ({ width: `${width}px` } as CSSProperties)}
      data-collapsed={compact}
      aria-label={t('desktopSidebar.mainNavigation')}
    >
      <nav className="flex flex-1 flex-col gap-1 px-2 pt-3">
        {primaryNavigationItems.map((item) => (
          <SidebarButton
            key={item.id}
            item={item}
            active={activeTab === item.id}
            compact={compact}
            count={item.id === 'chats' ? chatCount : undefined}
            profileName={profileName}
            profileAvatar={profileAvatar}
            onPress={() => onNavigate(item.id)}
          />
        ))}
      </nav>
      {!compact ? <OrbitArt className="nav-orbit" /> : null}

      <div className="grid shrink-0 grid-cols-1 auto-rows-10 gap-1 overflow-hidden p-2 contain-[layout_paint]">
        {!forcedCompact ? (
          <div className="h-10 w-full overflow-hidden">
            <AppTooltip
              content={collapseLabel}
              placement="right"
              disabled={!compact}
              triggerClassName="block size-full overflow-hidden"
            >
              <Button
                fullWidth
                size="lg"
                variant="ghost"
                className={sidebarButtonClass}
                aria-label={collapseLabel}
                aria-expanded={!collapsed}
                onPress={onToggleCollapsed}
              >
                <span className="grid size-6 shrink-0 place-items-center">
                  <Icon name="sidebar" className="size-4" />
                </span>
                <SidebarText>{collapseLabel}</SidebarText>
              </Button>
            </AppTooltip>
          </div>
        ) : null}

        <SidebarButton
          item={settingsNavigationItem}
          active={activeTab === settingsNavigationItem.id}
          compact={compact}
          profileName={profileName}
          profileAvatar={profileAvatar}
          onPress={() => onNavigate(settingsNavigationItem.id)}
        />
      </div>
    </aside>
  );
}
