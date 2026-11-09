// 개발·테스트용: Storage 키가 없을 때 데이터 폴더의 사진을 보여 준다 (운영은 Storage 주소를 바로 쓴다)
import { localBlobs } from '@/server/photos';

export const runtime = 'nodejs';

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const local = localBlobs();
  if (!local || !/^[\w-]+\.(webp|jpg)$/.test(name)) return new Response('not found', { status: 404 });
  try {
    const body = await local.read(name);
    return new Response(new Uint8Array(body), { headers: { 'Content-Type': name.endsWith('.webp') ? 'image/webp' : 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' } });
  } catch {
    return new Response('not found', { status: 404 });
  }
}
