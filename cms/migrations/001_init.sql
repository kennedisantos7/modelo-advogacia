-- =====================================================================
-- 001_init — Estrutura inicial do CMS imobiliário (Fase 01)
-- Migração NÃO destrutiva: apenas CREATE ... IF NOT EXISTS e INSERT ... ON CONFLICT DO NOTHING.
-- Requer PostgreSQL 13+ (gen_random_uuid nativo).
-- =====================================================================

-- ---------- Função utilitária: updated_at automático ----------
CREATE OR REPLACE FUNCTION cms_set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------- Perfis (usuários do painel) ----------
CREATE TABLE IF NOT EXISTS profiles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name   text NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 120),
  email       text NOT NULL CHECK (char_length(email) BETWEEN 5 AND 254),
  phone       text CHECK (phone IS NULL OR char_length(phone) <= 30),
  role        text NOT NULL DEFAULT 'broker' CHECK (role IN ('admin', 'broker')),
  avatar_url  text CHECK (avatar_url IS NULL OR char_length(avatar_url) <= 500),
  creci       text CHECK (creci IS NULL OR char_length(creci) <= 40),
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_lower_uq ON profiles (lower(email));
DROP TRIGGER IF EXISTS profiles_updated_at ON profiles;
CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION cms_set_updated_at();

-- Credenciais ficam separadas do perfil (minimização: o perfil nunca carrega o hash).
CREATE TABLE IF NOT EXISTS auth_credentials (
  profile_id          uuid PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  password_hash       text NOT NULL,
  password_updated_at timestamptz NOT NULL DEFAULT now()
);

-- Sessões: o id é o SHA-256 do token do cookie (o token em si nunca é salvo).
CREATE TABLE IF NOT EXISTS auth_sessions (
  id            text PRIMARY KEY,
  profile_id    uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  csrf_token    text NOT NULL,
  ip            text,
  user_agent    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_sessions_profile_idx ON auth_sessions (profile_id);
CREATE INDEX IF NOT EXISTS auth_sessions_expires_idx ON auth_sessions (expires_at);

-- Recuperação de senha: guarda apenas o hash do token, uso único, com expiração.
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id  uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS password_reset_tokens_profile_idx ON password_reset_tokens (profile_id);

-- ---------- Imóveis ----------
CREATE SEQUENCE IF NOT EXISTS property_reference_seq START WITH 1001;

CREATE TABLE IF NOT EXISTS properties (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id             uuid REFERENCES profiles(id) ON DELETE SET NULL,
  reference_code       text NOT NULL CHECK (reference_code ~ '^[A-Z0-9][A-Z0-9-]{1,29}$'),
  title                text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 140),
  slug                 text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 160),
  short_description    text CHECK (short_description IS NULL OR char_length(short_description) <= 300),
  description          text CHECK (description IS NULL OR char_length(description) <= 8000),
  property_type        text CHECK (property_type IS NULL OR property_type IN (
                         'casa','apartamento','cobertura','sobrado','kitnet','studio','terreno',
                         'chacara','fazenda','sala_comercial','galpao','loja','empreendimento')),
  purpose              text CHECK (purpose IS NULL OR purpose IN ('sale','rent','sale_rent')),
  publication_status   text NOT NULL DEFAULT 'draft'
                         CHECK (publication_status IN ('draft','published','unpublished','archived')),
  availability_status  text NOT NULL DEFAULT 'available'
                         CHECK (availability_status IN ('available','reserved','sold','rented')),
  sale_price           numeric(14,2) CHECK (sale_price IS NULL OR sale_price >= 0),
  rental_price         numeric(14,2) CHECK (rental_price IS NULL OR rental_price >= 0),
  condominium_fee      numeric(12,2) CHECK (condominium_fee IS NULL OR condominium_fee >= 0),
  property_tax         numeric(12,2) CHECK (property_tax IS NULL OR property_tax >= 0),
  property_tax_period  text CHECK (property_tax_period IS NULL OR property_tax_period IN ('monthly','yearly')),
  promotional_price    numeric(14,2) CHECK (promotional_price IS NULL OR promotional_price >= 0),
  price_on_request     boolean NOT NULL DEFAULT false,
  total_area           numeric(12,2) CHECK (total_area IS NULL OR total_area >= 0),
  built_area           numeric(12,2) CHECK (built_area IS NULL OR built_area >= 0),
  private_area         numeric(12,2) CHECK (private_area IS NULL OR private_area >= 0),
  bedrooms             smallint CHECK (bedrooms IS NULL OR bedrooms BETWEEN 0 AND 100),
  suites               smallint CHECK (suites IS NULL OR suites BETWEEN 0 AND 100),
  bathrooms            smallint CHECK (bathrooms IS NULL OR bathrooms BETWEEN 0 AND 100),
  parking_spaces       smallint CHECK (parking_spaces IS NULL OR parking_spaces BETWEEN 0 AND 500),
  floors               smallint CHECK (floors IS NULL OR floors BETWEEN 0 AND 300),
  construction_year    smallint CHECK (construction_year IS NULL OR construction_year BETWEEN 1800 AND 2100),
  condition            text CHECK (condition IS NULL OR condition IN
                         ('new','under_construction','excellent','good','needs_renovation')),
  is_featured          boolean NOT NULL DEFAULT false,
  is_launch            boolean NOT NULL DEFAULT false,
  show_on_home         boolean NOT NULL DEFAULT false,
  accepts_financing    boolean NOT NULL DEFAULT false,
  accepts_exchange     boolean NOT NULL DEFAULT false,
  allows_negotiation   boolean NOT NULL DEFAULT false,
  is_exclusive         boolean NOT NULL DEFAULT false,
  allows_visits        boolean NOT NULL DEFAULT true,
  allows_whatsapp      boolean NOT NULL DEFAULT true,
  show_price           boolean NOT NULL DEFAULT true,
  show_full_address    boolean NOT NULL DEFAULT false,
  seo_title            text CHECK (seo_title IS NULL OR char_length(seo_title) <= 70),
  seo_description      text CHECK (seo_description IS NULL OR char_length(seo_description) <= 170),
  version              integer NOT NULL DEFAULT 1,
  creation_key         uuid UNIQUE,
  published_at         timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  archived_at          timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS properties_reference_code_uq ON properties (reference_code);
CREATE UNIQUE INDEX IF NOT EXISTS properties_slug_uq ON properties (slug);
CREATE INDEX IF NOT EXISTS properties_owner_idx ON properties (owner_id);
CREATE INDEX IF NOT EXISTS properties_publication_idx ON properties (publication_status);
CREATE INDEX IF NOT EXISTS properties_availability_idx ON properties (availability_status);
CREATE INDEX IF NOT EXISTS properties_type_idx ON properties (property_type);
CREATE INDEX IF NOT EXISTS properties_purpose_idx ON properties (purpose);
CREATE INDEX IF NOT EXISTS properties_featured_idx ON properties (is_featured) WHERE is_featured;
CREATE INDEX IF NOT EXISTS properties_created_idx ON properties (created_at DESC);
CREATE INDEX IF NOT EXISTS properties_updated_idx ON properties (updated_at DESC);
CREATE INDEX IF NOT EXISTS properties_title_lower_idx ON properties (lower(title));
-- Catálogo público (Fase 02): publicados e disponíveis.
CREATE INDEX IF NOT EXISTS properties_public_catalog_idx ON properties (published_at DESC)
  WHERE publication_status = 'published';
DROP TRIGGER IF EXISTS properties_updated_at ON properties;
CREATE TRIGGER properties_updated_at BEFORE UPDATE ON properties
  FOR EACH ROW EXECUTE FUNCTION cms_set_updated_at();

CREATE TABLE IF NOT EXISTS property_locations (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id       uuid NOT NULL UNIQUE REFERENCES properties(id) ON DELETE CASCADE,
  zip_code          text CHECK (zip_code IS NULL OR zip_code ~ '^[0-9]{8}$'),
  state             text CHECK (state IS NULL OR state ~ '^[A-Z]{2}$'),
  city              text CHECK (city IS NULL OR char_length(city) <= 100),
  neighborhood      text CHECK (neighborhood IS NULL OR char_length(neighborhood) <= 100),
  street            text CHECK (street IS NULL OR char_length(street) <= 160),
  street_number     text CHECK (street_number IS NULL OR char_length(street_number) <= 20),
  complement        text CHECK (complement IS NULL OR char_length(complement) <= 100),
  condominium_name  text CHECK (condominium_name IS NULL OR char_length(condominium_name) <= 120),
  latitude          numeric(9,6) CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude         numeric(9,6) CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180)
);
CREATE INDEX IF NOT EXISTS property_locations_city_idx ON property_locations (lower(city));
CREATE INDEX IF NOT EXISTS property_locations_neighborhood_idx ON property_locations (lower(neighborhood));

CREATE TABLE IF NOT EXISTS property_media (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id   uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  storage_path  text NOT NULL UNIQUE,
  thumb_path    text,
  media_type    text NOT NULL DEFAULT 'photo' CHECK (media_type IN ('photo','floor_plan')),
  alt_text      text CHECK (alt_text IS NULL OR char_length(alt_text) <= 200),
  sort_order    integer NOT NULL DEFAULT 0,
  is_cover      boolean NOT NULL DEFAULT false,
  width         integer,
  height        integer,
  size_bytes    integer,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS property_media_property_idx ON property_media (property_id, sort_order);
-- No máximo uma capa por imóvel.
CREATE UNIQUE INDEX IF NOT EXISTS property_media_one_cover_uq ON property_media (property_id) WHERE is_cover;

CREATE TABLE IF NOT EXISTS amenities (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  slug       text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  icon       text CHECK (icon IS NULL OR char_length(icon) <= 40),
  is_custom  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS property_amenities (
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  amenity_id  uuid NOT NULL REFERENCES amenities(id) ON DELETE CASCADE,
  PRIMARY KEY (property_id, amenity_id)
);
CREATE INDEX IF NOT EXISTS property_amenities_amenity_idx ON property_amenities (amenity_id);

CREATE TABLE IF NOT EXISTS property_videos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  video_url   text NOT NULL CHECK (video_url ~ '^https://' AND char_length(video_url) <= 500),
  video_type  text NOT NULL CHECK (video_type IN ('youtube','vimeo','virtual_tour')),
  UNIQUE (property_id, video_type)
);

-- ---------- Configurações do site (linha única) ----------
CREATE TABLE IF NOT EXISTS site_settings (
  id                 integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  broker_name        text NOT NULL DEFAULT '' CHECK (char_length(broker_name) <= 120),
  broker_creci       text CHECK (broker_creci IS NULL OR char_length(broker_creci) <= 40),
  broker_photo_path  text,
  contact_email      text CHECK (contact_email IS NULL OR char_length(contact_email) <= 254),
  contact_phone      text CHECK (contact_phone IS NULL OR char_length(contact_phone) <= 30),
  whatsapp_number    text CHECK (whatsapp_number IS NULL OR whatsapp_number ~ '^[0-9]{10,15}$'),
  instagram_url      text CHECK (instagram_url IS NULL OR instagram_url ~ '^https://(www\.)?instagram\.com/'),
  default_city       text CHECK (default_city IS NULL OR char_length(default_city) <= 100),
  default_state      text CHECK (default_state IS NULL OR default_state ~ '^[A-Z]{2}$'),
  office_address     text CHECK (office_address IS NULL OR char_length(office_address) <= 300),
  updated_by         uuid REFERENCES profiles(id) ON DELETE SET NULL,
  updated_at         timestamptz NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS site_settings_updated_at ON site_settings;
CREATE TRIGGER site_settings_updated_at BEFORE UPDATE ON site_settings
  FOR EACH ROW EXECUTE FUNCTION cms_set_updated_at();

-- Valores iniciais = dados públicos já exibidos no site (assets/js/data.js).
INSERT INTO site_settings (id, broker_name, broker_creci, contact_email, contact_phone, whatsapp_number, default_city, default_state)
VALUES (1, 'José Luiz', 'CRECI-PR 15.905 F', 'jlesperanca@msn.com', '(44) 99179-4422', '5544991794422', 'Maringá', 'PR')
ON CONFLICT (id) DO NOTHING;

-- ---------- Histórico administrativo ----------
CREATE TABLE IF NOT EXISTS property_activity_logs (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id  uuid REFERENCES properties(id) ON DELETE SET NULL,
  user_id      uuid REFERENCES profiles(id) ON DELETE SET NULL,
  action       text NOT NULL CHECK (char_length(action) <= 60),
  details      jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS property_activity_logs_created_idx ON property_activity_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS property_activity_logs_property_idx ON property_activity_logs (property_id);

-- ---------- Características padrão ----------
INSERT INTO amenities (name, slug, icon) VALUES
  ('Piscina', 'piscina', 'pool'),
  ('Área gourmet', 'area-gourmet', 'chef'),
  ('Churrasqueira', 'churrasqueira', 'flame'),
  ('Jardim', 'jardim', 'leaf'),
  ('Varanda', 'varanda', 'sun'),
  ('Elevador', 'elevador', 'elevator'),
  ('Academia', 'academia', 'dumbbell'),
  ('Playground', 'playground', 'kids'),
  ('Portaria 24 horas', 'portaria-24-horas', 'door'),
  ('Segurança', 'seguranca', 'shield'),
  ('Mobiliado', 'mobiliado', 'sofa'),
  ('Ar-condicionado', 'ar-condicionado', 'snow'),
  ('Energia solar', 'energia-solar', 'solar'),
  ('Escritório', 'escritorio', 'briefcase'),
  ('Closet', 'closet', 'hanger'),
  ('Lavanderia', 'lavanderia', 'washer'),
  ('Acessibilidade', 'acessibilidade', 'accessible'),
  ('Aceita animais', 'aceita-animais', 'paw'),
  ('Condomínio fechado', 'condominio-fechado', 'gate')
ON CONFLICT (slug) DO NOTHING;
