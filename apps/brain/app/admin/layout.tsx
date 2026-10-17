import { isSignedIn } from '@/lib/admin';
import { AdminNav } from './nav';

/** Every admin page: the shared bar once signed in, then the page. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
    const signedIn = await isSignedIn();
    return (
        <>
            {signedIn ? <AdminNav /> : null}
            {children}
        </>
    );
}
