import { BUILD, builtText, commitUrl } from './build.ts';

/** Which build this is, so testers can tell a fresh deploy from a cached page. */
export default function BuildTag({ className = '' }: { className?: string }) {
  const url = commitUrl(BUILD.commit);
  return (
    <p className={`build-tag ${className}`.trim()}>
      Build{' '}
      {url ? (
        <a href={url} target="_blank" rel="noreferrer">
          {BUILD.commit}
        </a>
      ) : (
        BUILD.commit
      )}{' '}
      · built {builtText(BUILD.builtAt)}
    </p>
  );
}
