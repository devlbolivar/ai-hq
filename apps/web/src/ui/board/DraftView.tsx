import type { DraftOutput, NetworkId } from '@ai-hq/domain';

function Hashtags({ tags }: { readonly tags: readonly string[] }) {
  if (tags.length === 0) return null;
  return <p className="mt-2 text-sky-300">{tags.join(' ')}</p>;
}

function Text({ children }: { readonly children: string }) {
  if (children === '') return null;
  return <p className="whitespace-pre-wrap">{children}</p>;
}

function Label({ children }: { readonly children: string }) {
  return (
    <p className="mt-2 text-[0.65rem] font-semibold tracking-wide text-slate-400 uppercase">
      {children}
    </p>
  );
}

/** Content of a draft version laid out by its kind (data-model.md "DraftOutput"). */
export function DraftView({
  draft,
  platform,
}: {
  readonly draft: DraftOutput;
  readonly platform: NetworkId;
}) {
  switch (draft.kind) {
    case 'text':
      return (
        <div>
          <Text>{draft.text}</Text>
          <Hashtags tags={draft.hashtags} />
          {draft.aspectRatio && (
            <p className="mt-2 text-xs text-slate-400">Ratio {draft.aspectRatio}</p>
          )}
        </div>
      );
    case 'thread':
      return (
        <div>
          <ol aria-label="Posts del hilo" className="flex flex-col gap-2">
            {draft.posts.map((post, i) => (
              <li key={i} className="rounded-md border border-slate-700 p-2">
                <span className="mr-1 text-xs text-slate-400">
                  {i + 1}/{draft.posts.length}
                </span>
                <span className="whitespace-pre-wrap">{post}</span>
              </li>
            ))}
          </ol>
          <Hashtags tags={draft.hashtags} />
        </div>
      );
    case 'video':
      return (
        <div>
          {platform === 'youtube' && draft.title !== '' && (
            <>
              <Label>Título</Label>
              <p className="font-semibold">{draft.title}</p>
            </>
          )}
          <Label>Hook</Label>
          <Text>{draft.hook}</Text>
          <Label>Partes</Label>
          <ol aria-label="Partes" className="list-decimal pl-5">
            {draft.beats.map((beat, i) => (
              <li key={i} className="whitespace-pre-wrap">
                {beat}
              </li>
            ))}
          </ol>
          <Label>CTA</Label>
          <Text>{draft.cta}</Text>
          <p className="mt-2 text-xs text-slate-400">
            Duración {draft.durationSec} s · Ratio {draft.aspectRatio}
          </p>
          {draft.caption !== '' && (
            <Label>{platform === 'youtube' ? 'Descripción' : 'Caption'}</Label>
          )}
          <Text>{draft.caption}</Text>
          <Hashtags tags={draft.hashtags} />
        </div>
      );
    case 'carousel':
      return (
        <div>
          <ol aria-label="Slides" className="flex flex-col gap-2">
            {draft.slides.map((slide, i) => (
              <li key={i} className="rounded-md border border-slate-700 p-2">
                <p className="text-xs text-slate-400">Slide {i + 1}</p>
                {slide.title !== '' && <p className="font-semibold">{slide.title}</p>}
                <Text>{slide.body}</Text>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-slate-400">Ratio {draft.aspectRatio}</p>
          {draft.caption !== '' && <Label>Caption</Label>}
          <Text>{draft.caption}</Text>
          <Hashtags tags={draft.hashtags} />
        </div>
      );
  }
}
