import { createContext, useContext } from 'react'

export const Route = createContext(null)
export const useRouter = () => useContext(Route).router
export const usePathname = () => useContext(Route).path
