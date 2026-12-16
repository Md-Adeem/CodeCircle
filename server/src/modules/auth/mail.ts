import nodemailer from 'nodemailer';
import type { Config } from '../../config/env.js';
export function verificationMailer(config:Config){
 const transport=config.mailMode==='smtp'?nodemailer.createTransport({host:config.smtp.host,port:config.smtp.port,secure:config.smtp.secure,requireTLS:!config.smtp.secure,auth:{user:config.smtp.user,pass:config.smtp.password},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000}):null;
 return async(email:string,token:string,purpose: "verify"|"reset"="verify")=>{
  const url=`${config.appOrigin}/${purpose==="reset"?"reset-password":"verify-email"}#token=${token}`;
  if(!transport){if(config.nodeEnv==='production')throw new Error('SMTP required');return purpose==="reset"?{devResetUrl:url}:{devVerificationUrl:url};}
  await transport.sendMail({from:config.smtp.from,to:email,subject:purpose==='reset'?'Reset your CodeCircle password':'Verify your CodeCircle account',text:purpose==='reset'?`Open this link within 30 minutes to reset your password: \n\n${url}\n\nIf you did not request this, ignore it. Never share this link.`:`Welcome to CodeCircle! Open this link within 30 minutes and enter your account password to verify your email:\n\n${url}\n\nIf you did not register, ignore this message. Never share this link.`});
  return {};
 };
}
