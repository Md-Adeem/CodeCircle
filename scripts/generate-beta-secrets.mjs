import {randomBytes} from 'node:crypto';
// Run only in a private local terminal, never in CI or logged remote console.
const email=(process.argv[2]??'').toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error('Provide the founder email');
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,value=0,secret='';for(const byte of randomBytes(20)){value=(value<<8)|byte;bits+=8;while(bits>=5){secret+=alphabet[(value>>>(bits-5))&31];bits-=5;}}
console.log('Save these privately in your password manager and Render secret settings. Do not commit or screenshot.');console.log('ADMIN_TOTP_SECRETS_JSON='+JSON.stringify({[email]:secret}));console.log('Authenticator setup key: '+secret+' (time-based, SHA1, 6 digits, 30 seconds)');console.log('BETA_INVITE_CODE='+randomBytes(24).toString('base64url'));
