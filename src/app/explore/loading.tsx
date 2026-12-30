import './explore-nholm.css';

export default function ExploreLoading() {
  return (
    <div className="exp-scope min-h-screen w-full px-3 pt-8 sm:px-5">
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="exp-skeleton h-11 w-44 rounded-full" />
          <div className="exp-skeleton h-4 w-96 max-w-full rounded-full" />
        </div>
        <div className="exp-skeleton h-14 w-full rounded-full" />
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="exp-skeleton h-10 w-24 shrink-0 rounded-full" />
          ))}
        </div>
        <div className="exp-skeleton h-64 w-full rounded-[34px]" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
          {Array.from({ length: 14 }).map((_, i) => (
            <div key={i} className="space-y-2.5">
              <div className="exp-skeleton aspect-[2/3] w-full rounded-[24px]" />
              <div className="exp-skeleton h-4 w-4/5 rounded-full" />
              <div className="exp-skeleton h-3 w-1/2 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
