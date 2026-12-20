import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Filter,
  Flame,
  Leaf,
  Search,
  Sprout,
  X,
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { localizeCategory } from '../i18n/localizeDomain';
import ProductCard from '../components/marketplace/ProductCard';

const CATEGORY_VALUES = ['', 'vegetables', 'fruits', 'grains'];

export default function Marketplace() {
  const { t } = useTranslation();
  const toast = useToast();
  const [searchParams] = useSearchParams();

  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  const [searchInput, setSearchInput] = useState(() => searchParams.get('q') || '');
  const [appliedQuery, setAppliedQuery] = useState(() => searchParams.get('q') || '');
  const [category, setCategory] = useState(() => searchParams.get('category') || '');
  const [listingType, setListingType] = useState(
    () => searchParams.get('listingType') || ''
  );
  const [isOrganic, setIsOrganic] = useState(() => searchParams.get('isOrganic') === 'true');
  const [inStock, setInStock] = useState(true);
  const [sort, setSort] = useState('freshness');
  const [page, setPage] = useState(1);
  const [coords, setCoords] = useState(null);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        page,
        limit: 12,
        sort,
      };
      if (appliedQuery) params.q = appliedQuery;
      if (category) params.category = category;
      if (listingType) params.listingType = listingType;
      if (isOrganic) params.isOrganic = 'true';
      if (inStock) params.inStock = 'true';
      if (coords) {
        params.lat = coords.lat;
        params.lng = coords.lng;
      }

      const res = await api.get('/products', { params });
      setProducts(res.data.data.products || []);
      setPagination(res.data.data.pagination || { total: 0, page: 1, totalPages: 1 });
    } catch (err) {
      toast.error(err.message || 'Could not load marketplace products.');
    } finally {
      setLoading(false);
    }
  }, [appliedQuery, category, listingType, isOrganic, inStock, sort, page, coords, toast]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setAppliedQuery(searchInput.trim());
  };

  const handleSortChange = (nextSort) => {
    setSort(nextSort);
    setPage(1);
    if (nextSort === 'distance' && !coords && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          toast.success('Using your location to sort nearest farms.');
        },
        () => {
          toast.info('Location access declined; showing freshest available produce first.');
        },
        { timeout: 5000 }
      );
    }
  };

  const handleClearFilters = () => {
    setSearchInput('');
    setAppliedQuery('');
    setCategory('');
    setListingType('');
    setIsOrganic(false);
    setInStock(true);
    setSort('freshness');
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    appliedQuery || category || listingType || isOrganic || !inStock
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-farm-800 to-farm-700 p-6 text-white shadow-sm sm:p-8">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-farm-100">
              <Sprout className="h-3.5 w-3.5 text-harvest-400" aria-hidden="true" />
              {t('marketplace.pill')}
            </span>
            <h1 className="mt-3 font-display text-2xl font-extrabold sm:text-3xl">
              {t('marketplace.title')}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-farm-100">
              {t('marketplace.subtitle')}
            </p>
          </div>

          <button
            type="button"
            onClick={() => handleSortChange('distance')}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 self-start rounded-xl bg-white/15 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/25 md:self-auto"
          >
            <Compass className="h-4 w-4 text-harvest-400" aria-hidden="true" />
            <span>{coords ? t('marketplace.locationActive') : t('marketplace.sortDistanceBtn')}</span>
          </button>
        </div>
      </div>

      {/* Semantic Search & Filter Controls */}
      <search className="mt-6 rounded-2xl border border-earth-200 bg-white p-4 shadow-sm">
        <form
          onSubmit={handleSearchSubmit}
          className="flex flex-col gap-3 md:flex-row md:items-center"
        >
          <div className="relative flex-1">
            <label htmlFor="marketplace-search" className="visually-hidden">
              {t('marketplace.searchAria')}
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
              aria-hidden="true"
            />
            <input
              id="marketplace-search"
              name="q"
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                if (e.target.value === '') {
                  setAppliedQuery('');
                  setPage(1);
                }
              }}
              enterKeyHint="search"
              placeholder={t('marketplace.searchPlaceholder')}
              className="form-control w-full rounded-xl border border-stone-300 bg-earth-50/50 py-2.5 pl-10 pr-4 text-sm text-stone-900 placeholder:text-stone-400 focus:border-farm-600 focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label htmlFor="sort-select" className="text-xs font-semibold text-stone-600">
              {t('marketplace.sortLabel')}
            </label>
            <select
              id="sort-select"
              value={sort}
              onChange={(e) => handleSortChange(e.target.value)}
              className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800"
            >
              <option value="freshness">{t('marketplace.sortFreshness')}</option>
              <option value="price_asc">{t('marketplace.sortPriceAsc')}</option>
              <option value="price_desc">{t('marketplace.sortPriceDesc')}</option>
              <option value="distance">{t('marketplace.sortDistance')}</option>
              <option value="rating">{t('marketplace.sortRating')}</option>
            </select>

            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-farm-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-farm-700"
            >
              {t('common.search')}
            </button>
          </div>
        </form>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-earth-100 pt-3.5">
          {/* Category & Listing Mode Pills */}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Category filter">
            {CATEGORY_VALUES.map((val) => {
              const active = category === val;
              return (
                <button
                  key={val || 'all'}
                  type="button"
                  onClick={() => {
                    setCategory(val);
                    setPage(1);
                  }}
                  aria-pressed={active}
                  className={`min-h-[38px] rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-farm-600 text-white shadow-sm'
                      : 'bg-earth-100 text-stone-700 hover:bg-earth-200'
                  }`}
                >
                  {val ? localizeCategory(val) : t('marketplace.allProduce')}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setListingType((prev) =>
                  prev === 'pre_harvest' ? '' : 'pre_harvest'
                );
                setPage(1);
              }}
              aria-pressed={listingType === 'pre_harvest'}
              className={`min-h-[38px] rounded-full border px-4 py-1.5 text-xs font-bold transition ${
                listingType === 'pre_harvest'
                  ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
              }`}
            >
              {t('marketplace.preHarvestBtn')}
            </button>

            <button
              type="button"
              onClick={() => {
                setListingType((prev) =>
                  prev === 'flash_rescue' ? '' : 'flash_rescue'
                );
                setPage(1);
              }}
              aria-pressed={listingType === 'flash_rescue'}
              className={`inline-flex min-h-[38px] items-center gap-1 rounded-full border px-4 py-1.5 text-xs font-bold transition ${
                listingType === 'flash_rescue'
                  ? 'border-orange-600 bg-orange-600 text-white shadow-sm'
                  : 'border-orange-200 bg-orange-50 text-orange-800 hover:bg-orange-100'
              }`}
            >
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              {t('marketplace.flashRescueBtn')}
            </button>
          </div>

          {/* Toggles */}
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-stone-700">
              <input
                type="checkbox"
                checked={isOrganic}
                onChange={(e) => {
                  setIsOrganic(e.target.checked);
                  setPage(1);
                }}
                className="h-4 w-4 rounded accent-farm-600"
              />
              <Leaf className="h-4 w-4 text-farm-600" aria-hidden="true" />
              <span>{t('marketplace.organicOnly')}</span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-stone-700">
              <input
                type="checkbox"
                checked={inStock}
                onChange={(e) => {
                  setInStock(e.target.checked);
                  setPage(1);
                }}
                className="h-4 w-4 rounded accent-farm-600"
              />
              <span>{t('marketplace.inStockOnly')}</span>
            </label>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                {t('common.reset')}
              </button>
            )}
          </div>
        </div>
      </search>

      {/* Flash Rescue Highlight Banner */}
      {listingType === 'flash_rescue' && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-200 bg-gradient-to-r from-orange-50 to-amber-50 p-4 text-xs text-orange-950">
          <div className="flex items-start gap-2.5">
            <Flame className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" aria-hidden="true" />
            <div>
              <p className="font-display text-sm font-extrabold text-orange-950">
                {t('marketplace.flashBannerTitle')}
              </p>
              <p className="mt-0.5 text-orange-900">
                {t('marketplace.flashBannerSub')}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Results Header */}
      <div className="mt-6 flex items-center justify-between text-sm text-stone-600">
        <p className="font-medium">
          {t('marketplace.showingCount', {
            shown: products.length,
            total: pagination.total,
          })}
        </p>
      </div>

      {/* Grid / Loading / Empty State */}
      {loading ? (
        <div className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[...Array(8)].map((_, i) => (
            <div
              key={i}
              className="h-80 animate-pulse rounded-2xl border border-earth-200 bg-white p-4"
            >
              <div className="h-40 rounded-xl bg-earth-100" />
              <div className="mt-4 h-4 w-1/3 rounded bg-earth-100" />
              <div className="mt-2 h-5 w-2/3 rounded bg-earth-100" />
              <div className="mt-6 h-8 w-full rounded bg-earth-100" />
            </div>
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-earth-300 bg-white p-12 text-center">
          <Filter className="mx-auto h-10 w-10 text-earth-400" aria-hidden="true" />
          <h2 className="mt-3 font-display text-xl font-bold text-stone-900">
            {t('marketplace.emptyTitle')}
          </h2>
          <p className="mt-1.5 text-sm text-stone-600">
            {t('marketplace.emptySub')}
          </p>
          <button
            type="button"
            onClick={handleClearFilters}
            className="mt-5 inline-flex min-h-[44px] items-center rounded-xl bg-farm-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-farm-700"
          >
            {t('marketplace.clearFilters')}
          </button>
        </div>
      ) : (
        <div className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {products.map((product) => (
            <ProductCard key={product._id} product={product} />
          ))}
        </div>
      )}

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <nav
          aria-label="Marketplace pagination"
          className="mt-10 flex items-center justify-center gap-3"
        >
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            {t('common.previous')}
          </button>
          <span className="text-sm font-medium text-stone-700">
            {t('common.pageOf', {
              page: pagination.page,
              total: pagination.totalPages,
            })}
          </span>
          <button
            type="button"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-40"
          >
            {t('common.next')}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </nav>
      )}
    </div>
  );
}
