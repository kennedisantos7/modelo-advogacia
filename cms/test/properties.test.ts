import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';
import request from 'supertest';
import { createUser, fullPropertyData, login, makeJpeg, setup, type Session, type TestEnv } from './helpers.js';

const PASS = 'SenhaForte123';

describe('imóveis: cadastro, mídias e ciclo de vida', () => {
  let env: TestEnv;
  let admin: Session;
  let broker: Session;

  before(async () => {
    env = await setup();
    await createUser(env.ctx.db, 'admin@teste.com', PASS, 'admin');
    await createUser(env.ctx.db, 'broker@teste.com', PASS, 'broker');
    admin = await login(env.app, 'admin@teste.com', PASS);
    broker = await login(env.app, 'broker@teste.com', PASS);
  });
  after(async () => { await env.close(); });

  async function upload(s: Session, propertyId: string, buf: Buffer, filename = 'foto.jpg', type = 'image/jpeg') {
    return s.agent.post(`/api/admin/properties/${propertyId}/media`).attach('file', buf, { filename, contentType: type });
  }

  it('salva rascunho incompleto (apenas título) com código e slug automáticos', async () => {
    const res = await admin.agent.post('/api/admin/properties').send({ data: { title: 'Rascunho rápido' } });
    assert.equal(res.status, 201);
    assert.equal(res.body.publication_status, 'draft');
    assert.match(res.body.reference_code, /^JL-\d+$/);
    assert.equal(res.body.slug, 'rascunho-rapido');
    assert.ok(res.body.publish_issues.length > 0);

    const again = await admin.agent.get(`/api/admin/properties/${res.body.id}`);
    assert.equal(again.status, 200);
    assert.equal(again.body.title, 'Rascunho rápido');
  });

  it('valida campos (frontend e backend) e sanitiza HTML', async () => {
    const bad = await admin.agent.post('/api/admin/properties').send({ data: { title: 'x', property_type: 'castelo', sale_price: -5 } });
    assert.equal(bad.status, 422);
    assert.ok(bad.body.fields.title);
    assert.ok(bad.body.fields.property_type);
    assert.ok(bad.body.fields.sale_price);

    const xss = await admin.agent.post('/api/admin/properties').send({ data: { title: '<script>alert(1)</script>Casa segura', description: '<img src=x onerror=alert(1)>Texto' } });
    assert.equal(xss.status, 201);
    assert.equal(xss.body.title, 'alert(1)Casa segura');
    assert.equal(xss.body.description, 'Texto');

    const unknownField = await admin.agent.post('/api/admin/properties').send({ data: { title: 'Campo extra', owner_id: randomUUID() } });
    assert.equal(unknownField.status, 422, 'não aceita campos não previstos (ex.: owner_id)');
  });

  it('impede duplicidade: código de referência único e envio idempotente', async () => {
    const key = randomUUID();
    const a = await admin.agent.post('/api/admin/properties').send({ creation_key: key, data: { title: 'Idempotente', reference_code: 'ra-9001' } });
    assert.equal(a.status, 201);
    assert.equal(a.body.reference_code, 'RA-9001');
    const b = await admin.agent.post('/api/admin/properties').send({ creation_key: key, data: { title: 'Idempotente', reference_code: 'ra-9001' } });
    assert.equal(b.status, 200);
    assert.equal(b.body.id, a.body.id);
    const c = await admin.agent.post('/api/admin/properties').send({ data: { title: 'Outro', reference_code: 'RA-9001' } });
    assert.equal(c.status, 409);
    assert.ok(c.body.fields.reference_code);
  });

  let propertyId = '';
  let version = 0;

  it('cadastra imóvel completo e persiste localização, características, valores e vídeos', async () => {
    const amen = await admin.agent.get('/api/admin/amenities');
    assert.ok(amen.body.items.length >= 19);
    const piscina = amen.body.items.find((a: { slug: string }) => a.slug === 'piscina');
    const custom = await admin.agent.post('/api/admin/amenities').send({ name: 'Adega climatizada' });
    assert.equal(custom.status, 201);

    const res = await admin.agent.post('/api/admin/properties').send({
      data: {
        ...fullPropertyData,
        amenity_ids: [piscina.id, custom.body.id],
        videos: { youtube: 'https://youtu.be/dQw4w9WgXcQ', vimeo: 'https://vimeo.com/76979871', virtual_tour: 'https://my.matterport.com/show/?m=abc' },
      },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    propertyId = res.body.id;
    version = res.body.version;
    assert.equal(res.body.location.zip_code, '87000000');
    assert.equal(res.body.location.state, 'PR');
    assert.equal(res.body.sale_price, 1850000);
    assert.equal(res.body.condominium_fee, 1150.5);
    assert.equal(res.body.amenity_ids.length, 2);
    assert.equal(res.body.videos.youtube, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.equal(res.body.show_full_address, false, 'endereço completo privado por padrão');
    assert.deepEqual(res.body.publish_issues.map((i: { field: string }) => i.field), ['media']);
  });

  it('rejeita vídeos com HTML/scripts ou hosts inválidos', async () => {
    const res = await admin.agent.put(`/api/admin/properties/${propertyId}`).send({
      version, data: { title: fullPropertyData.title, videos: { youtube: '<iframe src="https://evil"></iframe>', virtual_tour: 'javascript:alert(1)' } },
    });
    assert.equal(res.status, 422);
    assert.ok(res.body.fields['videos.youtube']);
    assert.ok(res.body.fields['videos.virtual_tour']);
  });

  it('não publica sem fotografia', async () => {
    const res = await admin.agent.post(`/api/admin/properties/${propertyId}/actions`).send({ action: 'publish' });
    assert.equal(res.status, 422);
    assert.ok(res.body.fields.media);
  });

  const mediaIds: string[] = [];

  it('faz upload real, otimiza e remove metadados GPS', async () => {
    const res = await upload(admin, propertyId, await makeJpeg(3000, 2000, true));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.is_cover, true, 'primeira foto vira capa');
    assert.ok(res.body.width <= 2400);
    mediaIds.push(res.body.id);

    const { rows } = await env.ctx.db.query<{ storage_path: string }>('SELECT storage_path FROM property_media WHERE id = $1', [res.body.id]);
    const stored = await readFile(env.ctx.storage.resolve(rows[0]!.storage_path));
    const meta = await sharp(stored).metadata();
    assert.equal(meta.format, 'webp');
    assert.equal(meta.exif, undefined, 'EXIF/GPS removido');

    for (let i = 0; i < 2; i++) {
      const r = await upload(admin, propertyId, await makeJpeg(1200, 900));
      assert.equal(r.status, 201);
      assert.equal(r.body.is_cover, false);
      mediaIds.push(r.body.id);
    }
  });

  it('bloqueia arquivos inválidos (conteúdo falso, formato não suportado, muito pequeno)', async () => {
    const fake = await upload(admin, propertyId, Buffer.from('<?php echo "x"; ?>'), 'foto.jpg', 'image/jpeg');
    assert.equal(fake.status, 415);
    const svg = await upload(admin, propertyId, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), 'a.svg', 'image/svg+xml');
    assert.equal(svg.status, 415);
    const gif = await upload(admin, propertyId, await sharp({ create: { width: 300, height: 300, channels: 3, background: '#fff' } }).gif().toBuffer(), 'a.jpg', 'image/jpeg');
    assert.equal(gif.status, 415);
    const tiny = await upload(admin, propertyId, await makeJpeg(50, 50));
    assert.equal(tiny.status, 422);
  });

  it('reordena a galeria, troca a capa e edita texto alternativo', async () => {
    const reversed = [...mediaIds].reverse();
    const order = await admin.agent.put(`/api/admin/properties/${propertyId}/media/order`).send({ ids: reversed });
    assert.equal(order.status, 200);
    const cover = await admin.agent.post(`/api/admin/media/${mediaIds[2]}/cover`);
    assert.equal(cover.status, 200);
    const alt = await admin.agent.patch(`/api/admin/media/${mediaIds[1]}`).send({ alt_text: 'Sala de estar <b>ampla</b>' });
    assert.equal(alt.status, 200);

    const p = await admin.agent.get(`/api/admin/properties/${propertyId}`);
    assert.deepEqual(p.body.media.map((m: { id: string }) => m.id), reversed);
    assert.equal(p.body.media.find((m: { is_cover: boolean }) => m.is_cover).id, mediaIds[2]);
    assert.equal(p.body.media.find((m: { id: string }) => m.id === mediaIds[1]).alt_text, 'Sala de estar ampla');
    version = p.body.version;
  });

  it('substitui uma foto mantendo a posição', async () => {
    const res = await admin.agent.put(`/api/admin/media/${mediaIds[1]}/file`).attach('file', await makeJpeg(1000, 1000), { filename: 'nova.jpg', contentType: 'image/jpeg' });
    assert.equal(res.status, 200);
    assert.equal(res.body.width, 1000);
  });

  it('mídia de rascunho é privada; após publicar fica pública', async () => {
    assert.equal((await request(env.app).get(`/media/${mediaIds[0]}/thumb`)).status, 404);
    assert.equal((await admin.agent.get(`/media/${mediaIds[0]}/thumb`)).status, 200);

    const pub = await admin.agent.post(`/api/admin/properties/${propertyId}/actions`).send({ action: 'publish' });
    assert.equal(pub.status, 200, JSON.stringify(pub.body));
    assert.equal(pub.body.publication_status, 'published');
    assert.ok(pub.body.published_at);

    const open = await request(env.app).get(`/media/${mediaIds[0]}/full`);
    assert.equal(open.status, 200);
    assert.equal(open.headers['content-type'], 'image/webp');
  });

  it('evita sobrescrita silenciosa (controle de versão)', async () => {
    const stale = await admin.agent.put(`/api/admin/properties/${propertyId}`).send({ version, data: { title: 'Título antigo' } });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.conflict, true);

    const fresh = await admin.agent.get(`/api/admin/properties/${propertyId}`);
    const ok = await admin.agent.put(`/api/admin/properties/${propertyId}`).send({ version: fresh.body.version, data: { title: 'Casa contemporânea renovada' } });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.title, 'Casa contemporânea renovada');
    assert.equal(ok.body.version, fresh.body.version + 1);
    version = ok.body.version;
  });

  it('não deixa um anúncio publicado ficar incompleto', async () => {
    const res = await admin.agent.put(`/api/admin/properties/${propertyId}`).send({ version, data: { title: 'Casa contemporânea renovada', sale_price: null } });
    assert.equal(res.status, 422);
    assert.ok(res.body.fields.sale_price);
  });

  it('valida transições de status no backend', async () => {
    const act = (action: string, id = propertyId) => admin.agent.post(`/api/admin/properties/${id}/actions`).send({ action });
    assert.equal((await act('publish')).status, 409, 'já publicado');
    assert.equal((await act('mark_rented')).status, 409, 'imóvel só de venda não pode ser alugado');
    assert.equal((await act('feature')).status, 200);
    assert.equal((await act('feature')).status, 409);
    assert.equal((await act('mark_sold')).body.availability_status, 'sold');
    assert.equal((await act('unpublish')).body.publication_status, 'unpublished');
    assert.equal((await act('publish')).body.publication_status, 'published', 'republicação permitida');
    const archived = await act('archive');
    assert.equal(archived.body.publication_status, 'archived');
    assert.equal(archived.body.is_featured, false);
    assert.equal((await act('publish')).status, 409, 'arquivado precisa ser restaurado');
    assert.equal((await act('restore')).body.publication_status, 'draft');
    assert.equal((await act('mark_available')).body.availability_status, 'available');
    assert.equal((await act('voar')).status, 422);
  });

  it('registra histórico e calcula indicadores reais no dashboard', async () => {
    const d = await admin.agent.get('/api/admin/dashboard');
    assert.equal(d.status, 200);
    const { rows } = await env.ctx.db.query<{ n: number }>('SELECT count(*)::int AS n FROM properties');
    assert.equal(d.body.counts.total, Number(rows[0]!.n));
    assert.ok(d.body.counts.drafts >= 1);
    assert.ok(d.body.recent_activity.length > 0);
    assert.ok(d.body.recent_activity.some((a: { action: string }) => a.action === 'restored'));
  });

  it('duplica imóvel com mídias como novo rascunho', async () => {
    const res = await admin.agent.post(`/api/admin/properties/${propertyId}/duplicate`);
    assert.equal(res.status, 201);
    assert.equal(res.body.publication_status, 'draft');
    assert.notEqual(res.body.reference_code, 'RA-9001');
    assert.equal(res.body.media.length, 3);
    assert.match(res.body.title, /\(cópia\)$/);
    assert.equal((await admin.agent.get(`/media/${res.body.media[0].id}/thumb`)).status, 200);
  });

  it('lista com busca, filtros, ordenação e paginação', async () => {
    const all = await admin.agent.get('/api/admin/properties?page_size=2&page=1&sort=title&dir=asc');
    assert.equal(all.status, 200);
    assert.equal(all.body.items.length, 2);
    assert.ok(all.body.total >= 5);
    assert.ok(all.body.total_pages >= 3);

    const byCity = await admin.agent.get('/api/admin/properties?city=maring');
    assert.ok(byCity.body.items.every((i: { city: string }) => i.city === 'Maringá'));
    assert.ok(byCity.body.items.length >= 2);

    const byCode = await admin.agent.get('/api/admin/properties?q=RA-9001');
    assert.equal(byCode.body.items.length, 1);

    const byPrice = await admin.agent.get('/api/admin/properties?min_price=1000000&max_price=2000000&type=casa&purpose=sale');
    assert.ok(byPrice.body.items.length >= 1);
    assert.ok(byPrice.body.items[0].cover_thumb_url);

    const injection = await admin.agent.get(`/api/admin/properties?q=${encodeURIComponent("'; DROP TABLE properties; --")}`);
    assert.equal(injection.status, 200);
    assert.equal(injection.body.total, 0);
    assert.equal((await env.ctx.db.query('SELECT 1 FROM properties LIMIT 1')).rowCount, 1);

    assert.equal((await admin.agent.get('/api/admin/properties?sort=senha')).status, 422);
  });

  it('corretor não acessa nem altera imóveis de outro usuário', async () => {
    assert.equal((await broker.agent.get(`/api/admin/properties/${propertyId}`)).status, 404);
    assert.equal((await broker.agent.post(`/api/admin/properties/${propertyId}/actions`).send({ action: 'archive' })).status, 404);
    assert.equal((await broker.agent.delete(`/api/admin/properties/${propertyId}`).send({ confirm_code: 'RA-9001' })).status, 404);
    assert.equal((await upload(broker, propertyId, await makeJpeg())).status, 404);
    assert.equal((await broker.agent.delete(`/api/admin/media/${mediaIds[0]}`)).status, 404);
    const list = await broker.agent.get('/api/admin/properties');
    assert.equal(list.body.total, 0);
  });

  it('remove foto e reatribui a capa', async () => {
    const p0 = await admin.agent.get(`/api/admin/properties/${propertyId}`);
    const coverId = p0.body.media.find((m: { is_cover: boolean }) => m.is_cover).id;
    assert.equal((await admin.agent.delete(`/api/admin/media/${coverId}`)).status, 200);
    const p1 = await admin.agent.get(`/api/admin/properties/${propertyId}`);
    assert.equal(p1.body.media.length, 2);
    assert.equal(p1.body.media.filter((m: { is_cover: boolean }) => m.is_cover).length, 1);
  });

  it('exclusão definitiva exige confirmação explícita do código', async () => {
    const code = (await admin.agent.get(`/api/admin/properties/${propertyId}`)).body.reference_code as string;
    const wrong = await admin.agent.delete(`/api/admin/properties/${propertyId}`).send({ confirm_code: 'ERRADO' });
    assert.equal(wrong.status, 422);
    const missing = await admin.agent.delete(`/api/admin/properties/${propertyId}`);
    assert.equal(missing.status, 422);
    const ok = await admin.agent.delete(`/api/admin/properties/${propertyId}`).send({ confirm_code: code.toLowerCase() });
    assert.equal(ok.status, 200);
    assert.equal((await admin.agent.get(`/api/admin/properties/${propertyId}`)).status, 404);
    const { rows } = await env.ctx.db.query<{ n: number }>("SELECT count(*)::int AS n FROM property_activity_logs WHERE action = 'deleted'");
    assert.equal(Number(rows[0]!.n), 1, 'histórico preservado após exclusão');
  });

  it('configurações do corretor persistem', async () => {
    const res = await admin.agent.put('/api/admin/settings').send({
      broker_name: 'José Luiz', broker_creci: 'CRECI-PR 15.905 F', contact_email: 'contato@exemplo.com',
      contact_phone: '(44) 99179-4422', whatsapp_number: '+55 (44) 99179-4422', instagram_url: '@joseluiz.imoveis',
      default_city: 'Maringá', default_state: 'pr', office_address: 'Av. Teste, 1',
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.whatsapp_number, '5544991794422');
    assert.equal(res.body.instagram_url, 'https://www.instagram.com/joseluiz.imoveis/');
    const photo = await admin.agent.post('/api/admin/settings/photo').attach('file', await makeJpeg(600, 600), { filename: 'eu.jpg', contentType: 'image/jpeg' });
    assert.equal(photo.status, 200);
    assert.ok(photo.body.broker_photo_url);
    const again = await admin.agent.get('/api/admin/settings');
    assert.equal(again.body.default_state, 'PR');
    assert.equal((await request(env.app).get('/media/broker-photo')).status, 200);
  });
});
