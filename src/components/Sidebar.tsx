import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Calendar,
  MessageSquare,
  IndianRupee,
  Users,
  TestTube,
  Bell,
  FileText,
  Settings,
  Target,
  Radar,
  X,
} from "lucide-react";

import { hasPermission } from "../utils/hasPermission";
import type { PermissionKey } from "../utils/permissions";
import { canAccessLeads } from "../utils/leads";
import { getTrackerAccess } from "../api/phleboTracker";

/* ===================== COLORS ===================== */
const PRIMARY = "#635bff";
const SECONDARY = "#1b2230";
const TEXT = "#c7cbe0";
const DISABLED = "#6b7280";
const SIDEBAR_BG = "#121621";
const BORDER = "#1a1f2b";

/* ===================== TYPES ===================== */
interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

interface MenuItem {
  icon: React.ElementType;
  label: string;
  path: string;
  permission?: PermissionKey;
  /** Opt-in extra access check (e.g. role-based); item is disabled when it returns false. */
  allow?: (user: any) => boolean;
  /** Shown only when the server says so (e.g. the phlebo tracker). */
  serverGate?: "phleboTracker";
}

/* ===================== MENU CONFIG ===================== */
const menuItems: MenuItem[] = [
  { icon: LayoutDashboard, label: "Dashboard", path: "/dashboard" },
  { icon: Calendar, label: "Bookings", path: "/bookings" },
  { icon: Target, label: "Leads", path: "/leads", allow: canAccessLeads },
  { icon: MessageSquare, label: "Enquiry", path: "/enquiry" },
  { icon: IndianRupee, label: "Incentives", path: "/incentives" },
  { icon: Users, label: "Customers", path: "/customers", permission: "customers" },
  { icon: Radar, label: "Phlebo tracker", path: "/phlebo-tracker", serverGate: "phleboTracker" },
  { icon: Users, label: "Old Leads", path: "/old-leads", permission: "old_leads" },
  { icon: TestTube, label: "Lab Products", path: "/lab-products", permission: "lab_products" },
  { icon: Bell, label: "Notifications", path: "/notifications", permission: "notifications" },
  { icon: FileText, label: "Content Management", path: "/content-management", permission: "content_management" },
  { icon: Settings, label: "Settings", path: "/settings"},
];

/* ===================== COMPONENT ===================== */
const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const location = useLocation();

  const rawUser = localStorage.getItem("user");
  const user = rawUser ? JSON.parse(rawUser) : null;

  // Phlebo tracker menu: view_all users and managers with phlebos below them,
  // only while tracking is on (the server decides; cached for the session).
  const [trackerOk, setTrackerOk] = useState(false);
  useEffect(() => {
    if (!user) return;
    let alive = true;
    getTrackerAccess().then((a) => alive && setTrackerOk(!!a?.tracking_enabled && !!a?.can_view));
    return () => {
      alive = false;
    };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Desktop rail: expand only when hovering a menu icon (after a short delay),
  // stay open while the pointer is anywhere on the sidebar, collapse on leave.
  // The empty rail strip next to the page (e.g. table tick boxes) doesn't trigger it.
  const [expanded, setExpanded] = useState(false);
  const openTimer = useRef<number | null>(null);
  const clearOpenTimer = () => {
    if (openTimer.current !== null) {
      window.clearTimeout(openTimer.current);
      openTimer.current = null;
    }
  };
  const scheduleOpen = () => {
    if (expanded || openTimer.current !== null) return;
    openTimer.current = window.setTimeout(() => {
      openTimer.current = null;
      setExpanded(true);
    }, 150);
  };
  const collapse = () => {
    clearOpenTimer();
    setExpanded(false);
  };
  useEffect(() => clearOpenTimer, []);

  const handleNavigation = (path: string, disabled: boolean) => {
    if (disabled) return;
    navigate(path);
    onClose();
    collapse();
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Desktop: keeps a 64px slot in the page layout; the sidebar itself is
          fixed and slides out OVER the content on hover, so nothing jumps. */}
      <div className="hidden lg:block lg:w-16 lg:shrink-0" aria-hidden />

      {/* Sidebar
          - Phones/tablets: full-width drawer toggled by the menu button (unchanged).
          - Desktop (lg+): icon-only rail; hover or keyboard focus expands it. */}
      <aside
        data-expanded={expanded ? "true" : "false"}
        onMouseLeave={collapse}
        className={`
          group/sidebar
          fixed top-0 left-0 h-full w-64 z-50 overflow-hidden
          transform transition-transform duration-300
          lg:translate-x-0 lg:transition-[width,box-shadow] lg:duration-200 lg:ease-out
          ${expanded ? "lg:w-60 lg:shadow-2xl" : "lg:w-16"}
          lg:focus-within:w-60 lg:focus-within:shadow-2xl
          ${isOpen ? "translate-x-0" : "-translate-x-full"}
        `}
        style={{ backgroundColor: SIDEBAR_BG, borderRight: `1px solid ${BORDER}` }}
      >
        {/* ===================== HEADER ===================== */}
        <div
          className="relative flex h-20 items-center justify-center px-4 lg:h-16 lg:px-3"
          style={{ borderBottom: `1px solid ${BORDER}` }}
        >
          {/* Full logo: phones, and desktop while expanded */}
          <img
            src="/logo1.png"
            alt="DrPathCare"
            className="h-16 object-contain lg:hidden lg:h-11 lg:group-data-[expanded=true]/sidebar:block lg:group-focus-within/sidebar:block"
          />
          {/* Logo mark: collapsed desktop rail */}
          <img
            src="/crm.png"
            alt="DrPathCare"
            className="hidden h-9 w-9 rounded-lg object-cover lg:block lg:group-data-[expanded=true]/sidebar:hidden lg:group-focus-within/sidebar:hidden"
          />

          <button onClick={onClose} className="absolute right-4 lg:hidden" aria-label="Close menu">
            <X className="w-5 h-5" style={{ color: TEXT }} />
          </button>
        </div>

        {/* ===================== MENU ===================== */}
        <nav className="p-4 lg:px-3">
          <ul className="space-y-2 lg:space-y-1">
            {menuItems.map(({ icon: Icon, label, path, permission, allow, serverGate }) => {
              const isActive = location.pathname.startsWith(path);
              if (serverGate === "phleboTracker" && !trackerOk) return null;
              // items with an `allow` check (Leads) are hidden, not greyed out
              if (allow && !allow(user)) return null;
              const allowed = !permission || hasPermission(user, permission);

              return (
                <li key={path}>
                  <button
                    onClick={() => handleNavigation(path, !allowed)}
                    disabled={!allowed}
                    title={label}
                    aria-label={label}
                    className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition lg:px-[10px] lg:py-2.5"
                    style={{
                      backgroundColor: isActive ? PRIMARY : "transparent",
                      color: !allowed
                        ? DISABLED
                        : isActive
                        ? "#ffffff"
                        : TEXT,
                      cursor: allowed ? "pointer" : "not-allowed",
                      opacity: allowed ? 1 : 0.5,
                    }}
                    onMouseEnter={(e) => {
                      scheduleOpen();
                      if (!isActive && allowed) {
                        e.currentTarget.style.backgroundColor = SECONDARY;
                      }
                    }}
                    onMouseLeave={(e) => {
                      // leaving an icon before the delay = just passing by: don't open
                      if (!expanded) clearOpenTimer();
                      if (!isActive) {
                        e.currentTarget.style.backgroundColor = "transparent";
                      }
                    }}
                  >
                    <Icon
                      className="w-5 h-5 shrink-0"
                      style={{
                        color: !allowed
                          ? DISABLED
                          : isActive
                          ? "#ffffff"
                          : TEXT,
                      }}
                    />
                    {/* Label: always on phones; on desktop only while expanded */}
                    <span className="font-medium whitespace-nowrap transition-opacity duration-150 lg:opacity-0 lg:group-data-[expanded=true]/sidebar:opacity-100 lg:group-focus-within/sidebar:opacity-100">
                      {label}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
    </>
  );
};

export default Sidebar;
