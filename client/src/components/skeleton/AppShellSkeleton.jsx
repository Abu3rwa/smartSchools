import PageSkeleton from './PageSkeleton';

/** The app frame (side menu, header, cards) while the account is being restored. */
const AppShellSkeleton = () => (
    <div className="shell-skeleton">
        <div className="shell-skeleton-side" aria-hidden="true" />
        <div className="shell-skeleton-main">
            <div className="shell-skeleton-header" aria-hidden="true" />
            <div className="shell-skeleton-body"><PageSkeleton /></div>
        </div>
    </div>
);

export default AppShellSkeleton;
