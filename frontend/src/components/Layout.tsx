import React, { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Factory,
  ShieldCheck,
  Users,
  FileText,
  LogOut,
  Package,
  Truck,
  Box,
  ClipboardList,
  Wrench,
  ArrowLeftRight,
  BrainCircuit,
  Warehouse,
  ShieldAlert,
  LayoutDashboard,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function Layout() {
  const { user, logout, hasPermission } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const navItems = [
    { to: '/', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard, show: true },
    {
      to: '/predictive',
      label: 'Predictive Planning',
      shortLabel: 'Predict',
      icon: BrainCircuit,
      show: hasPermission('predictive:read'),
    },
    {
      to: '/department',
      label: 'Department Workspace',
      shortLabel: 'Dept',
      icon: Wrench,
      show: true,
    },
    {
      to: '/transfers',
      label: 'Transfers & WIP',
      shortLabel: 'Transfers',
      icon: ArrowLeftRight,
      show: true,
    },
    {
      to: '/orders',
      label: 'Orders & Batches',
      shortLabel: 'Orders',
      icon: ClipboardList,
      show: hasPermission('orders:read') || hasPermission('production:log'),
    },
    { to: '/pipeline', label: '11-Stage Pipeline', shortLabel: 'Pipeline', icon: Factory, show: true },
    { to: '/qc', label: 'Quality Control', shortLabel: 'QC', icon: ShieldAlert, show: true },
    {
      to: '/store',
      label: 'Central Store & Dispatch',
      shortLabel: 'Store',
      icon: Warehouse,
      show: true,
    },
    {
      to: '/products',
      label: 'Product Master & BOM',
      shortLabel: 'Products',
      icon: Box,
      show: hasPermission('products:read'),
    },
    {
      to: '/materials',
      label: 'Wood & Materials',
      shortLabel: 'Wood',
      icon: Package,
      show: hasPermission('materials:read'),
    },
    {
      to: '/procurement',
      label: 'Procurement & POs',
      shortLabel: 'POs',
      icon: Truck,
      show: hasPermission('materials:read'),
    },
    {
      to: '/users',
      label: 'User & Role Access',
      shortLabel: 'Users',
      icon: Users,
      show: user?.role === 'ADMIN',
    },
    {
      to: '/audit',
      label: 'Audit Trail',
      shortLabel: 'Audit',
      icon: FileText,
      show: hasPermission('audit:read'),
    },
  ];

  // Role-tailored bottom navigation items (4 primary + Menu button = 5)
  const getBottomBarRoutes = (): string[] => {
    switch (user?.role) {
      case 'SUPERVISOR':
        return ['/', '/department', '/transfers', '/qc'];
      case 'QC_INSPECTOR':
        return ['/', '/qc', '/department', '/transfers'];
      case 'STORE_MANAGER':
        return ['/', '/store', '/materials', '/transfers'];
      case 'VIEWER':
        return ['/', '/predictive', '/pipeline', '/orders'];
      case 'ADMIN':
      case 'PLANNER':
      default:
        return ['/', '/predictive', '/department', '/transfers'];
    }
  };

  const bottomRoutes = getBottomBarRoutes();
  const bottomItems = bottomRoutes
    .map((route) => navItems.find((n) => n.to === route && n.show))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const renderSidebarContent = (onNavigate?: () => void) => (
    <>
      <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400">
            <Factory className="h-5 w-5" />
          </div>
          <div>
            <div className="font-bold tracking-tight text-white">LIDL CB</div>
            <div className="text-[11px] uppercase tracking-wider text-amber-400/90">
              Predictive ERP
            </div>
          </div>
        </div>
        {onNavigate && (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="Close navigation menu"
            className="lg:hidden h-11 w-11 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems
          .filter((item) => item.show)
          .map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
      </nav>

      <div className="p-4 border-t border-slate-800 space-y-3 safe-bottom">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-medium text-white truncate">{user?.fullName}</div>
            <div className="text-xs text-slate-400 truncate">{user?.email}</div>
            <span className="inline-block mt-1 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded bg-slate-800 text-amber-300 border border-slate-700">
              {user?.role}
              {user?.department ? ` · ${user.department.code}` : ''}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void logout()}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-950 text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 bg-slate-900 border-r border-slate-800 flex-col sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-slate-900/95 backdrop-blur border-b border-slate-800 safe-top">
        <div className="flex items-center justify-between px-3 py-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="h-11 w-11 flex items-center justify-center rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 cursor-pointer shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="font-bold text-sm text-white truncate">LIDL CB</div>
              <div className="text-[10px] uppercase tracking-wider text-amber-400 truncate">
                {user?.role}
                {user?.department ? ` · ${user.department.code}` : ''}
              </div>
            </div>
          </div>

          <NavLink
            to="/department"
            className="px-3 py-2 min-h-[44px] inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold shrink-0"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Dept</span>
          </NavLink>
        </div>
      </header>

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-slate-900 border-r border-slate-800 flex flex-col h-full">
            {renderSidebarContent(() => setDrawerOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 pb-24 lg:pb-8">
        <div className="max-w-7xl mx-auto px-3 py-4 sm:px-5 sm:py-5 lg:p-6">
          <Outlet />
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-slate-900/95 backdrop-blur border-t border-slate-800 safe-bottom"
      >
        <div className="grid grid-cols-5 gap-1 px-1 py-1">
          {bottomItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center min-h-[48px] rounded-lg px-1 py-1 text-[10px] font-medium transition-colors ${
                    isActive
                      ? 'text-amber-300 bg-amber-500/15'
                      : 'text-slate-400 hover:text-slate-200'
                  }`
                }
              >
                <Icon className="h-4 w-4 mb-0.5 shrink-0" />
                <span className="truncate max-w-full">{item.shortLabel}</span>
              </NavLink>
            );
          })}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex flex-col items-center justify-center min-h-[48px] rounded-lg px-1 py-1 text-[10px] font-medium text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <Menu className="h-4 w-4 mb-0.5 shrink-0" />
            <span>More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
