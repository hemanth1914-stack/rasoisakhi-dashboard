import { useMemo, useState } from 'react';
import { ChevronLeft, Play, X } from 'lucide-react';
import recipesData from '../data/recipes.json';
import { rankRecipes } from '../lib/recipes.js';

const PLACEHOLDER_GRADIENTS = [
  'from-[#C9D7FF] via-[#DCEEFB] to-[#DCCBFF]',
  'from-[#DDF0E4] via-[#DCEEFB] to-[#E4E7FB]',
  'from-[#FCE7D6] via-[#F7F0DC] to-[#FBE0E0]',
  'from-[#E4E7FB] via-[#C9D7FF] to-[#DDF0E4]',
];

export default function RecipeResultsPage({ items = [], queryLabel = '', onClose }) {
  const [activeVideo, setActiveVideo] = useState(null);

  const rankedRecipes = useMemo(
    () => rankRecipes(items, recipesData),
    [items]
  );

  const headerText =
    queryLabel ||
    (items.length > 0
      ? items.map((it) => it.name).join(', ')
      : 'All recipes');

  return (
    <div className="space-y-4">
      {/* Top rounded search bar (08 reference) */}
      <div className="flex items-center gap-3 rounded-[24px] bg-[#F4F4F6] px-4 py-3 shadow-[0_6px_20px_rgba(20,38,60,0.08)]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back to Food List"
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#16181D] transition hover:bg-[#E8E8EB]"
        >
          <ChevronLeft size={22} />
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate border-b border-[#9AA4B2] pb-0.5 text-base font-medium text-[#16181D]">
            {headerText}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Clear search"
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#16181D] transition hover:bg-[#E8E8EB]"
        >
          <X size={20} />
        </button>
      </div>

      {/* 2-column grid of video/recipe cards (1 column on small phones) */}
      <section className="rs-card p-5 sm:p-6">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {rankedRecipes.map((recipe, idx) => {
            const hasVideo = Boolean(recipe.youtubeId);
            const thumbUrl =
              recipe.thumbnail ||
              (hasVideo
                ? `https://i.ytimg.com/vi/${recipe.youtubeId}/hqdefault.jpg`
                : null);
            const gradient =
              PLACEHOLDER_GRADIENTS[idx % PLACEHOLDER_GRADIENTS.length];

            return (
              <article
                key={recipe.id}
                onClick={() => hasVideo && setActiveVideo(recipe)}
                className={`rs-fade-in flex flex-col ${
                  hasVideo ? 'cursor-pointer group' : ''
                }`}
              >
                {/* Thumbnail or pleasant gradient placeholder */}
                <div
                  className={`relative aspect-video w-full overflow-hidden rounded-2xl bg-gradient-to-br ${gradient} shadow-sm`}
                >
                  {thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={recipe.title}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
                      <span className="line-clamp-2 text-base font-bold text-[#16181D]">
                        {recipe.title}
                      </span>
                      <span className="mt-2 rounded-full bg-white/85 px-3 py-0.5 text-[11px] font-semibold text-[#4A5568] shadow-xs">
                        Video coming soon
                      </span>
                    </div>
                  )}

                  {/* Duration badge at bottom-left (small red play icon + time) */}
                  {recipe.durationText && (
                    <span className="absolute bottom-2 left-2 inline-flex items-center gap-1.5 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-white">
                      <span className="inline-flex h-3.5 w-5 items-center justify-center rounded-[3px] bg-[#FF0000]">
                        <Play size={8} fill="white" className="text-white" />
                      </span>
                      {recipe.durationText}
                    </span>
                  )}
                </div>

                {/* Title (max 2 lines) */}
                <h2 className="mt-2.5 line-clamp-2 text-[15px] leading-snug font-semibold text-[#16181D]">
                  {recipe.title}
                </h2>

                {/* Circular avatar + channel name */}
                <div className="mt-1.5 flex items-center gap-2">
                  {recipe.channelAvatar ? (
                    <img
                      src={recipe.channelAvatar}
                      alt={recipe.channelName}
                      className="h-5 w-5 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#E8E8EB] text-[10px] font-bold text-[#4A5568]">
                      {(recipe.channelName || 'R')[0]}
                    </span>
                  )}
                  <span className="text-xs text-[#6B7280]">
                    {recipe.channelName}
                  </span>
                </div>

                {/* Missing ingredients chips */}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {recipe.missingIngredients.length === 0 ? (
                    <span className="rounded-full bg-[#DDF0E4] px-2.5 py-0.5 text-[11px] font-semibold text-[#1D6B3A]">
                      All ingredients ready
                    </span>
                  ) : (
                    recipe.missingIngredients.slice(0, 3).map((ing) => (
                      <span
                        key={ing}
                        className="rounded-full bg-[#E8E8EB] px-2.5 py-0.5 text-[11px] font-medium text-[#4A5568]"
                      >
                        Missing: {ing}
                      </span>
                    ))
                  )}
                  {recipe.missingIngredients.length > 3 && (
                    <span className="rounded-full bg-[#E8E8EB] px-2.5 py-0.5 text-[11px] font-medium text-[#6B7280]">
                      +{recipe.missingIngredients.length - 3} more
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* YouTube embed popup player */}
      {activeVideo && activeVideo.youtubeId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setActiveVideo(null)}
        >
          <div
            className="rs-slide-up w-full max-w-2xl overflow-hidden rounded-[28px] bg-[#16181D] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3 text-white">
              <h3 className="truncate text-sm font-semibold">
                {activeVideo.title}
              </h3>
              <button
                type="button"
                onClick={() => setActiveVideo(null)}
                aria-label="Close video"
                className="cursor-pointer rounded-full p-1 text-white/80 hover:bg-white/10 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>
            <div className="aspect-video w-full bg-black">
              <iframe
                title={activeVideo.title}
                src={`https://www.youtube.com/embed/${activeVideo.youtubeId}?autoplay=1`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
