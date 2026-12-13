import { Routes, Route, Link } from 'react-router-dom';
import { Header } from './components/layout/Header';
import { Footer } from './components/layout/Footer';
import { Landing } from './pages/Landing';
import { Preview } from './pages/Preview';
import { Account } from './pages/Account';
import { Status } from './pages/Status';
export default function App(){return <div className="flex min-h-screen flex-col"><a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-panel focus:p-3">Skip to content</a><Header/><div className="flex-1"><Routes><Route path="/" element={<Landing/>}/><Route path="/preview" element={<Preview/>}/><Route path="/sign-in" element={<Account/>}/><Route path="/register" element={<Account register/>}/><Route path="/status" element={<Status/>}/><Route path="*" element={<main id="main-content" className="shell py-20"><h1 className="text-3xl font-bold">Page not found</h1><Link to="/" className="btn-primary mt-5">Go home</Link></main>}/></Routes></div><Footer/></div>}
