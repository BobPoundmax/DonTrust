import { Spinner } from '@telegram-apps/telegram-ui';

type PageLoaderProps = {
  size?: 's' | 'm' | 'l';
};

export function PageLoader({ size = 'm' }: PageLoaderProps) {
  return (
    <div className="app-shell page-loader" role="status" aria-busy="true">
      <Spinner size={size} />
    </div>
  );
}
