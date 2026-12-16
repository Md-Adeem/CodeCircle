import { useQuery } from '@tanstack/react-query';
import { ApiError,authRequest,type AccountUser } from './api';
export const sessionKey=['account'] as const;
export function useSession(){return useQuery({queryKey:sessionKey,queryFn:async()=>{
 try{return (await authRequest<{user:AccountUser}>('me')).user;}
 catch(e){if(e instanceof ApiError&&e.status===401)return null;throw e;}
},retry:false,staleTime:0});}
