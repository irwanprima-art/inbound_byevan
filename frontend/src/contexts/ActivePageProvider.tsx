import type { ReactNode } from 'react';
import ActivePageContext from './ActivePageContext';

export default function ActivePageProvider({
    active,
    children,
}: {
    active: boolean;
    children: ReactNode;
}) {
    return (
        <ActivePageContext.Provider value={active}>
            {children}
        </ActivePageContext.Provider>
    );
}
