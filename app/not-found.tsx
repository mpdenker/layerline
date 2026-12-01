import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-4 py-24 text-center">
      <h1 className="text-3xl font-semibold">That page isn&apos;t on the floor.</h1>
      <Link href="/" className="mt-4 inline-block text-cyan">
        Back to the shop
      </Link>
    </main>
  );
}
