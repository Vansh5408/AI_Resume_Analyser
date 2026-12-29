export function Skeleton({ className = '', rounded = 'rounded-xl' }) {
  return <div aria-hidden="true" className={`shimmer ${rounded} ${className}`} />;
}

export function SkeletonCard({ className = '' }) {
  return (
    <div aria-hidden="true" className={`surface-card p-6 space-y-4 ${className}`}>
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-28" rounded="rounded-lg" />
        <Skeleton className="h-9 w-9" rounded="rounded-xl" />
      </div>
      <Skeleton className="h-8 w-24" rounded="rounded-lg" />
      <Skeleton className="h-3 w-40" rounded="rounded-md" />
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading dashboard">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-64" rounded="rounded-xl" />
          <Skeleton className="h-4 w-80 max-w-full" rounded="rounded-lg" />
        </div>
        <div className="flex gap-2.5">
          <Skeleton className="h-10 w-36" rounded="rounded-xl" />
          <Skeleton className="h-10 w-36" rounded="rounded-xl" />
        </div>
      </div>

      {/* Top bento row: Readiness hero + 4 KPI tiles */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5 surface-card p-6 flex items-center gap-6">
          <Skeleton className="h-28 w-28 shrink-0" rounded="rounded-full" />
          <div className="space-y-3 flex-1">
            <Skeleton className="h-5 w-32" rounded="rounded-lg" />
            <Skeleton className="h-4 w-full" rounded="rounded-lg" />
            <Skeleton className="h-4 w-4/5" rounded="rounded-lg" />
            <Skeleton className="h-8 w-28" rounded="rounded-full" />
          </div>
        </div>
        <div className="xl:col-span-7 grid grid-cols-2 gap-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </div>

      {/* Launch cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Skeleton className="h-32 w-full" rounded="rounded-2xl" />
        <Skeleton className="h-32 w-full" rounded="rounded-2xl" />
      </div>

      {/* History panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {[0, 1].map((col) => (
          <div key={col} className="surface-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <Skeleton className="h-5 w-44" rounded="rounded-lg" />
              <Skeleton className="h-4 w-16" rounded="rounded-md" />
            </div>
            {[0, 1, 2].map((row) => (
              <Skeleton key={row} className="h-16 w-full" rounded="rounded-xl" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function AnalyticsSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading analytics">
      {/* Header + Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-52" rounded="rounded-xl" />
          <Skeleton className="h-4 w-72" rounded="rounded-lg" />
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Skeleton className="h-10 w-44" rounded="rounded-xl" />
          <Skeleton className="h-10 w-40" rounded="rounded-xl" />
          <Skeleton className="h-10 w-28" rounded="rounded-xl" />
        </div>
      </div>

      {/* Readiness hero + stats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 surface-card p-6 flex items-center gap-6">
          <Skeleton className="h-32 w-32 shrink-0" rounded="rounded-full" />
          <div className="space-y-3 flex-1">
            <Skeleton className="h-5 w-36" rounded="rounded-lg" />
            <Skeleton className="h-4 w-full" rounded="rounded-lg" />
            <Skeleton className="h-4 w-2/3" rounded="rounded-lg" />
          </div>
        </div>
        <div className="lg:col-span-7 grid grid-cols-2 gap-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </div>

      {/* Charts grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {[0, 1, 2, 3].map((chart) => (
          <div key={chart} className="surface-card p-6 space-y-4">
            <Skeleton className="h-5 w-48" rounded="rounded-lg" />
            <Skeleton className="h-64 w-full" rounded="rounded-xl" />
          </div>
        ))}
      </div>

      {/* Table */}
      <div className="surface-card p-6 space-y-3">
        <Skeleton className="h-5 w-44" rounded="rounded-lg" />
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-12 w-full" rounded="rounded-xl" />
        ))}
      </div>
    </div>
  );
}
