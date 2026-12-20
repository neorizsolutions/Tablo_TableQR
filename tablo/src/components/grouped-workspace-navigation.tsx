import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Pin, PinOff } from "lucide-react";
import { isNavigationItemActive, type NavItem } from "@/config/navigation";
import {
  readPinnedMenus,
  sidebarGroup,
  WORKSPACE_GROUPS,
  type WorkspaceGroup,
} from "@/config/sidebar-navigation";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface Props {
  items: NavItem[];
  storageKey: string;
  pathname: string;
  activeTab?: string;
  rail: boolean;
  onExpand: () => void;
  renderItem: (item: NavItem, rail: boolean) => ReactNode;
}

export function GroupedWorkspaceNavigation({
  items,
  storageKey,
  pathname,
  activeTab,
  rail,
  onExpand,
  renderItem,
}: Props) {
  const instanceId = useId();
  const activePanel = useRef<HTMLDivElement>(null);
  const activeItem = items.find((item) => isNavigationItemActive(item, pathname, activeTab));
  const activeGroup = activeItem ? sidebarGroup(activeItem) : null;
  const [openGroup, setOpenGroup] = useState<WorkspaceGroup | null>(activeGroup);
  const [savedPins, setSavedPins] = useState(() => ({
    key: storageKey,
    ids: readPinnedMenus(storageKey),
  }));
  const pinIds = savedPins.key === storageKey ? savedPins.ids : readPinnedMenus(storageKey);
  const pinnable = items.filter((item) => item.id !== "overview" && item.section !== "utility");
  const pinned = pinIds.flatMap((id) => pinnable.filter((item) => item.id === id)).slice(0, 3);
  const overview = items.find((item) => item.id === "overview");

  useEffect(() => {
    setOpenGroup(activeGroup);
  }, [activeGroup, pathname, activeTab]);
  useEffect(() => {
    if (!rail && openGroup === activeGroup) {
      activePanel.current
        ?.querySelector('[aria-current="page"]')
        ?.scrollIntoView({ block: "nearest" });
    }
  }, [rail, openGroup, activeGroup, pathname, activeTab]);
  useEffect(() => {
    const sync = () => setSavedPins({ key: storageKey, ids: readPinnedMenus(storageKey) });
    window.addEventListener("tablo-sidebar-pins", sync);
    return () => window.removeEventListener("tablo-sidebar-pins", sync);
  }, [storageKey]);

  function togglePin(id: string) {
    const next = pinIds.includes(id)
      ? pinIds.filter((value) => value !== id)
      : [...pinned.map((item) => item.id), id].slice(0, 3);
    setSavedPins({ key: storageKey, ids: next });
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      window.dispatchEvent(new Event("tablo-sidebar-pins"));
    } catch {
      /* Keep this session's choices. */
    }
  }

  return (
    <>
      {overview && renderItem(overview, rail)}
      {pinned.length > 0 && (
        <div role="group" aria-label="Pinned shortcuts" className="space-y-1">
          {!rail && (
            <div className="flex items-center justify-between px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span>Pinned</span>
              <span>{pinned.length}/3</span>
            </div>
          )}
          {pinned.map((item) => (
            <div key={item.id} className="group/pin flex items-center gap-0.5">
              <div className="min-w-0 flex-1">{renderItem(item, rail)}</div>
              {!rail && (
                <button
                  type="button"
                  aria-label={`Unpin ${item.label}`}
                  title={`Unpin ${item.label}`}
                  onClick={() => togglePin(item.id)}
                  className="grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <PinOff className="size-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <div className={cn("space-y-1", pinned.length > 0 && "border-t border-border pt-3")}>
        {!rail && (
          <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Workspace
          </div>
        )}
        {WORKSPACE_GROUPS.map((group) => {
          const links = items.filter((item) => sidebarGroup(item) === group.id);
          if (!links.length) return null;
          const open = openGroup === group.id;
          const selected = activeGroup === group.id;
          const Icon = group.icon;
          const panelId = `${instanceId}-${group.id}`;
          const trigger = (
            <button
              type="button"
              aria-label={group.label}
              aria-expanded={!rail && open}
              aria-controls={!rail ? panelId : undefined}
              onClick={() => {
                setOpenGroup(open && !rail ? null : group.id);
                if (rail) onExpand();
              }}
              className={cn(
                "flex h-11 items-center rounded-xl text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                rail ? "mx-auto w-10 justify-center" : "w-full gap-2.5 px-3",
                selected ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted",
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {!rail && (
                <>
                  <span className="min-w-0 flex-1 text-left">{group.label}</span>
                  <span className="text-[10px] font-medium text-muted-foreground">
                    {links.length}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={cn(
                      "size-3.5 text-muted-foreground transition-transform",
                      open && "rotate-180",
                    )}
                  />
                </>
              )}
            </button>
          );
          return (
            <div key={group.id}>
              {rail ? (
                <Tooltip>
                  <TooltipTrigger asChild>{trigger}</TooltipTrigger>
                  <TooltipContent side="right">{group.label}</TooltipContent>
                </Tooltip>
              ) : (
                trigger
              )}
              {!rail && (
                <div
                  id={panelId}
                  ref={selected ? activePanel : undefined}
                  hidden={!open}
                  role="group"
                  aria-label={`${group.label} modules`}
                  className="ml-5 mt-1 space-y-0.5 border-l border-border pl-2"
                >
                  {links.map((item) => (
                    <div key={item.id} className="group/module flex items-center gap-0.5">
                      <div className="min-w-0 flex-1">{renderItem(item, false)}</div>
                      <button
                        type="button"
                        aria-label={`${pinIds.includes(item.id) ? "Unpin" : "Pin"} ${item.label}`}
                        title={
                          pinIds.includes(item.id)
                            ? "Remove shortcut"
                            : pinned.length >= 3
                              ? "Unpin a shortcut first (maximum 3)"
                              : "Pin shortcut"
                        }
                        disabled={!pinIds.includes(item.id) && pinned.length >= 3}
                        onClick={() => togglePin(item.id)}
                        className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-25"
                      >
                        <Pin
                          className={cn(
                            "size-3",
                            pinIds.includes(item.id) && "fill-primary text-primary",
                          )}
                        />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
