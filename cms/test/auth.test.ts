import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { createUser, login, setup, type TestEnv } from './helpers.js';

const PASS = 'SenhaForte123';

describe('autenticação e proteção de rotas', () => {
  let env: TestEnv;
  before(async () => {
    env = await setup();
    await createUser(env.ctx.db, 'admin@teste.com', PASS, 'admin');
  });
  after(async () => { await env.close(); });

  it('não existe rota pública de cadastro de administradores', async () => {
    const res = await request(env.app).post('/api/auth/register').send({ email: 'x@x.com', password: PASS });
    assert.equal(res.status, 404);
  });

  it('rejeita credenciais inválidas com mensagem genérica', async () => {
    const wrong = await request(env.app).post('/api/auth/login').send({ email: 'admin@teste.com', password: 'errada12345' });
    assert.equal(wrong.status, 401);
    const unknown = await request(env.app).post('/api/auth/login').send({ email: 'ninguem@teste.com', password: 'errada12345' });
    assert.equal(unknown.status, 401);
    assert.equal(wrong.body.error, unknown.body.error);
  });

  it('valida campos do login', async () => {
    const res = await request(env.app).post('/api/auth/login').send({ email: 'nao-e-email', password: '' });
    assert.equal(res.status, 422);
    assert.ok(res.body.fields.email);
  });

  it('login cria sessão com cookie HttpOnly/SameSite=Strict e logout encerra a sessão', async () => {
    const res = await request(env.app).post('/api/auth/login').send({ email: 'ADMIN@teste.com', password: PASS });
    assert.equal(res.status, 200);
    const cookie = String(res.headers['set-cookie']);
    assert.match(cookie, /cms_sid=/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);

    const s = await login(env.app, 'admin@teste.com', PASS);
    assert.equal((await s.agent.get('/api/admin/me')).status, 200);
    const out = await s.agent.post('/api/auth/logout');
    assert.equal(out.status, 200);
    assert.equal((await request(env.app).get('/api/admin/me').set('Cookie', s.cookie)).status, 401);
  });

  it('bloqueia API e páginas do painel sem sessão', async () => {
    assert.equal((await request(env.app).get('/api/admin/properties')).status, 401);
    assert.equal((await request(env.app).get('/api/admin/dashboard')).status, 401);
    const page = await request(env.app).get('/admin/imoveis');
    assert.equal(page.status, 303);
    assert.equal(page.headers.location, '/admin/login');
    assert.equal((await request(env.app).get('/admin/login')).status, 200);
  });

  it('exige token CSRF em operações de escrita', async () => {
    const s = await login(env.app, 'admin@teste.com', PASS);
    const res = await request(env.app).post('/api/admin/properties').set('Cookie', s.cookie).send({ data: { title: 'Sem CSRF' } });
    assert.equal(res.status, 403);
  });

  it('bloqueia requisições de outra origem', async () => {
    const s = await login(env.app, 'admin@teste.com', PASS);
    const res = await s.agent.post('/api/admin/properties').set('Origin', 'https://site-malicioso.com').send({ data: { title: 'Origem' } });
    assert.equal(res.status, 403);
  });

  it('aplica rate limiting no login', async () => {
    let last = 0;
    for (let i = 0; i < 7; i++) {
      const r = await request(env.app).post('/api/auth/login').send({ email: 'alvo@teste.com', password: 'tentativa123' });
      last = r.status;
    }
    assert.equal(last, 429);
  });

  it('recuperação de senha: resposta genérica, token de uso único e sessões encerradas', async () => {
    await createUser(env.ctx.db, 'recupera@teste.com', PASS, 'admin');
    const s = await login(env.app, 'recupera@teste.com', PASS);

    const unknown = await request(env.app).post('/api/auth/forgot-password').send({ email: 'naoexiste@teste.com' });
    const known = await request(env.app).post('/api/auth/forgot-password').send({ email: 'recupera@teste.com' });
    assert.equal(unknown.status, 200);
    assert.equal(known.status, 200);
    assert.equal(unknown.body.message, known.body.message);
    assert.equal(env.mails.length, 1);

    const token = /token=([^\s]+)/.exec(env.mails[0]!.text)?.[1];
    assert.ok(token);
    const weak = await request(env.app).post('/api/auth/reset-password').send({ token: decodeURIComponent(token), password: 'curta' });
    assert.equal(weak.status, 422);
    const ok = await request(env.app).post('/api/auth/reset-password').send({ token: decodeURIComponent(token), password: 'NovaSenha2026' });
    assert.equal(ok.status, 200);
    const reuse = await request(env.app).post('/api/auth/reset-password').send({ token: decodeURIComponent(token), password: 'OutraSenha2026' });
    assert.equal(reuse.status, 400);

    assert.equal((await request(env.app).get('/api/admin/me').set('Cookie', s.cookie)).status, 401, 'sessão antiga encerrada');
    assert.equal((await request(env.app).post('/api/auth/login').send({ email: 'recupera@teste.com', password: PASS })).status, 401);
    await login(env.app, 'recupera@teste.com', 'NovaSenha2026');
  });

  it('usuário não altera o próprio papel (role) nem e-mail pela API de perfil', async () => {
    const s = await login(env.app, 'admin@teste.com', PASS);
    const res = await s.agent.put('/api/admin/profile').send({ full_name: 'Novo Nome', role: 'admin', email: 'x@y.com' });
    assert.equal(res.status, 422);
    const ok = await s.agent.put('/api/admin/profile').send({ full_name: 'Novo Nome', phone: '(44) 99999-0000', creci: '15.905 F' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.full_name, 'Novo Nome');
    assert.equal(ok.body.email, 'admin@teste.com');
  });

  it('corretor (broker) não altera configurações do site', async () => {
    await createUser(env.ctx.db, 'broker@teste.com', PASS, 'broker');
    const s = await login(env.app, 'broker@teste.com', PASS);
    const res = await s.agent.put('/api/admin/settings').send({ broker_name: 'Invasor' });
    assert.equal(res.status, 403);
  });
});
