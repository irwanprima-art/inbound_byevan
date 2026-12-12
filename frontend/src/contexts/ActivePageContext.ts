import { createContext, useContext } from 'react';

const ActivePageContext = createContext(true);

export function usePageActive() {
    return useContext(ActivePageContext);
}

export default ActivePageContext;
