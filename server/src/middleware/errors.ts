import {PasswordWorkBusyError} from '../modules/auth/password-work.js';
import {log} from './logging.js';
import type { ErrorRequestHandler, RequestHandler } from 'express';
export const notFound:RequestHandler=(_req,res)=>{res.status(404).json({error:{code:'NOT_FOUND',message:'Route not found'}});};
export const errorHandler:ErrorRequestHandler=(error,_req,res,next)=>{
 if(res.headersSent){next(error);return;}
 if(error instanceof PasswordWorkBusyError){res.set('Retry-After','3').status(503).json({error:{code:'PASSWORD_WORK_BUSY',message:'Please retry in a few seconds.',retryAfterSeconds:3}});return;}
 const e=error as {type?:string;message?:string};
 if(e.type==='encoding.unsupported'){res.status(415).json({error:{code:'UNSUPPORTED_ENCODING',message:'Compressed request bodies are not accepted'}});return;}
 if(e.type==='entity.parse.failed'){res.status(400).json({error:{code:'INVALID_JSON',message:'Malformed JSON'}});return;}
 if(e.type==='entity.too.large'){res.status(413).json({error:{code:'PAYLOAD_TOO_LARGE',message:'Request body too large'}});return;}
 if(e.message==='ORIGIN_DENIED'){res.status(403).json({error:{code:'ORIGIN_DENIED',message:'Origin not allowed'}});return;}
 // Do not include request payloads, connection strings or stack traces in responses/logs.
 log('error','unhandled_api_error',{requestId:res.locals.requestId??'unknown'});
 res.status(500).json({error:{code:'INTERNAL_ERROR',message:'Unexpected server error'}});
};
