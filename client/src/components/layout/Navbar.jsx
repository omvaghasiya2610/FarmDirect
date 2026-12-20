import React, { useEffect, useRef } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ShieldCheck,
  ShoppingBasket,
  Sprout,
  Store,
  Truck,
  UserCircle2,
} from 'lucide-react';
import LanguageSwitcher from '../farmer/LanguageSwitcher';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { localizeRole } from '../../i18n/localizeDomain';

const ROLE_BADGE_STYLES = {
  farmer: 'bg-farm-100 text-farm-800 border-farm-200',
  customer: 'bg-earth-100 text-earth-800 border-earth-200',
  restaurant: 'bg-harvest-100 text-harvest-600 border-amber-200',
  admin: 'bg-stone-900 text-white border-stone-800',
};

export default function Navbar() {
  const { t, i18n } = useTranslation();
  const { user, isAuthenticated, logout } = useAuth();
  const { itemCount } = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const headerRef = useRef(null);
  const innerRef = useRef(null);
  const menuRef = useRef(null);

  // Measure inline fit dynamically with ResizeObserver and synchronize popover attribute
  useEffect(() => {
    const header = headerRef.current;
    const inner = innerRef.current;
    const menu = menuRef.current;
    if (!header || !inner || !menu) return;

    let lastWideWidth = 0;

    const syncLayout = () => {
      const wasOpen = menu.matches(':popover-open') || menu.classList.contains(':popover-open');
      header.classList.add('is-measuring');
      header.classList.add('is-wide');
      menu.removeAttribute('popover');

      const fitsInline = inner.scrollWidth <= inner.clientWidth + 2;

      if (fitsInline) {
        header.classList.add('is-wide');
        menu.removeAttribute('popover');
        lastWideWidth = inner.clientWidth;
      } else {
        header.classList.remove('is-wide');
        menu.setAttribute('popover', 'auto');
        if (wasOpen) {
          try {
            menu.showPopover?.();
          } catch {
            // ignore
          }
        }
      }

      requestAnimationFrame(() => {
        header.classList.remove('is-measuring');
      });
    };

    syncLayout();

    const observer = new ResizeObserver(() => {
      const isWide = header.classList.contains('is-wide');
      if (isWide || inner.clientWidth > lastWideWidth || inner.clientWidth > 640) {
        syncLayout();
      }
    });

    observer.observe(header);
    observer.observe(menu);

    return () => observer.disconnect();
  }, [isAuthenticated, user?.role, itemCount, i18n.language]);

  // Close mobile popover when navigating
  useEffect(() => {
    const menu = menuRef.current;
    if (menu && menu.hasAttribute('popover')) {
      try {
        menu.hidePopover?.();
      } catch {
        // ignore
      }
    }
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    toast.info('You have been signed out.');
    navigate('/');
  };

  const navLinkClass =
    'nav-link inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-stone-700 transition hover:bg-farm-50 hover:text-farm-800 min-h-[44px]';

  const showCartLink = !isAuthenticated || ['customer', 'restaurant'].includes(user?.role);

  const getRoleLinks = () => {
    if (!isAuthenticated) return [];
    switch (user.role) {
      case 'farmer':
        return [
          { to: '/farmer/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
          { to: '/farmer/products', label: t('nav.myProducts'), icon: Package },
          { to: '/farmer/orders', label: t('nav.farmOrders'), icon: Truck },
          { to: '/farmer/bulk-requests', label: t('nav.bulkQuotes'), icon: Store },
        ];
      case 'restaurant':
        return [
          { to: '/bulk-requests', label: t('nav.bulkOrders'), icon: Store },
          { to: '/orders', label: t('nav.myOrders'), icon: Truck },
        ];
      case 'admin':
        return [
          { to: '/admin', label: t('nav.adminPanel'), icon: ShieldCheck },
        ];
      case 'customer':
      default:
        return [
          { to: '/orders', label: t('nav.myOrders'), icon: Truck },
        ];
    }
  };

  const roleLinks = getRoleLinks();

  return (
    <header
      ref={headerRef}
      className="site-header border-b border-farm-100 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85"
    >
      <div
        ref={innerRef}
        className="header-inner mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8"
      >
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 rounded-xl py-1 pr-2 font-display text-xl font-extrabold tracking-tight text-farm-800"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-farm-600 text-white shadow-sm">
            <Sprout className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>{t('nav.brand')}</span>
        </Link>

        <nav className="site-nav flex items-center gap-2" aria-label="Primary">
          <LanguageSwitcher compact />
          <button
            type="button"
            className="menu-button inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-farm-200 bg-farm-50 px-3.5 py-2 text-sm font-semibold text-farm-900 transition hover:bg-farm-100"
            popovertarget="site-menu"
            popovertargetaction="toggle"
            aria-controls="site-menu"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
            <span>{t('nav.menu')}</span>
          </button>

          <ul id="site-menu" ref={menuRef} className="site-menu">
            <li>
              <NavLink to="/" end className={navLinkClass}>
                {t('nav.home')}
              </NavLink>
            </li>
            <li>
              <NavLink to="/marketplace" className={navLinkClass}>
                {t('nav.marketplace')}
              </NavLink>
            </li>

            {roleLinks.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <NavLink to={item.to} className={navLinkClass}>
                    <Icon className="h-4 w-4 text-farm-600" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                </li>
              );
            })}

            {showCartLink && (
              <li>
                <NavLink to="/cart" className={navLinkClass}>
                  <ShoppingBasket className="h-4 w-4 text-farm-600" aria-hidden="true" />
                  <span>{t('nav.cart')}</span>
                  {itemCount > 0 && (
                    <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-farm-600 px-1.5 py-0.5 text-[11px] font-bold text-white">
                      {itemCount}
                    </span>
                  )}
                </NavLink>
              </li>
            )}

            {isAuthenticated ? (
              <>
                <li>
                  <NavLink to="/notifications" className={navLinkClass}>
                    <Bell className="h-4 w-4 text-farm-600" aria-hidden="true" />
                    <span>{t('nav.alerts')}</span>
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/profile" className={navLinkClass}>
                    <UserCircle2 className="h-4 w-4 text-farm-600" aria-hidden="true" />
                    <span>{t('nav.profile')}</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${
                        ROLE_BADGE_STYLES[user.role] || ''
                      }`}
                    >
                      {localizeRole(user.role)}
                    </span>
                  </NavLink>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex min-h-[44px] w-full items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-red-700 transition hover:bg-red-50"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>{t('nav.signOut')}</span>
                  </button>
                </li>
              </>
            ) : (
              <>
                <li>
                  <NavLink to="/profile" className={navLinkClass}>
                    <UserCircle2 className="h-4 w-4 text-farm-600" aria-hidden="true" />
                    <span>{t('nav.profile')}</span>
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/login" className={navLinkClass}>
                    {t('nav.signIn')}
                  </NavLink>
                </li>
                <li>
                  <Link
                    to="/register"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-farm-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-farm-700"
                  >
                    {t('nav.getStarted')}
                  </Link>
                </li>
              </>
            )}
          </ul>
        </nav>
      </div>
    </header>
  );
}
