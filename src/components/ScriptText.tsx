import { memo, useMemo } from 'react';
import { cueStarts } from '../lib/cues';
import { tokenize } from '../lib/tokens';

interface Props {
  content: string;
}

export const ScriptText = memo(function ScriptText({ content }: Props) {
  const tokens = useMemo(() => tokenize(content), [content]);
  const starts = cueStarts(content);
  if (starts[0] !== 0) starts.unshift(0);
  return (
    <div>
      {starts.map((start, i) => (
        <div className="cue" key={start}>
          {tokens.slice(start, starts[i + 1]).map(({ id, char }) =>
            char === '\n' || char === '／' ? (
              <br key={id} />
            ) : (
              <span key={id} data-idx={id} className="word">
                {char}
              </span>
            ),
          )}
        </div>
      ))}
    </div>
  );
});
