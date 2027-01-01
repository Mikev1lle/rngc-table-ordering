-- Royal Nairobi Golf Club table ordering. Paste into Supabase > SQL Editor > Run.
create extension if not exists pgcrypto;

create table if not exists menu_items(
  id text primary key,
  name text not null,
  category text not null,
  price int not null,
  prep_min int,
  tags text[] default '{}',
  description text,
  nuts boolean default false,
  available boolean not null default true
);

create table if not exists deals(
  id text primary key,
  name text not null,
  description text,
  price int not null,
  was int,
  serves int,
  options jsonb default '[]',
  active boolean default true
);

create table if not exists members(
  member_no text primary key,
  name text not null,
  pin text not null,
  card_last4 text,
  phone text
);
alter table members add column if not exists phone text;

create table if not exists orders(
  id uuid primary key default gen_random_uuid(),
  table_no int not null,
  seating_area text not null default 'Clubhouse',
  member_no text,
  method text not null,
  reference text,
  items jsonb not null,
  tip_kes int not null default 0,
  total int not null,
  paid boolean default false,
  status text default 'New',
  created_at timestamptz default now()
);

alter table menu_items enable row level security;
alter table deals enable row level security;
alter table members enable row level security;  -- no policies: anon cannot read members
revoke all on public.members from public, anon, authenticated;
alter table orders enable row level security;

-- Remove permissive policies that may have been created by earlier installs.
drop policy if exists "read menu" on menu_items;
drop policy if exists "read deals" on deals;
drop policy if exists "staff update menu" on menu_items;
drop policy if exists "orders select" on orders;
drop policy if exists "orders insert" on orders;
drop policy if exists "orders update" on orders;
drop policy if exists "orders delete" on orders;

create policy "read menu" on menu_items for select using (true);
revoke all on public.menu_items from public, anon, authenticated;
grant select on public.menu_items to anon, authenticated;
revoke all on public.deals from public, anon, authenticated;
grant select on public.deals to anon, authenticated;
create policy "read deals" on deals for select using (true);
-- All order writes and private reads go through authenticated server routes.

create table if not exists member_auth_attempts(
  member_key text primary key,
  attempt_count int not null default 0,
  window_started_at timestamptz not null default now(),
  blocked_until timestamptz
);
alter table member_auth_attempts enable row level security;
revoke all on public.member_auth_attempts from public, anon, authenticated;

create or replace function verify_member(p_no text, p_name text, p_pin text)
returns table(member_no text, name text, card_last4 text)
language plpgsql security definer set search_path=public as $$
declare
  attempt_key text := trim(coalesce(p_no, ''));
  attempt_row member_auth_attempts%rowtype;
begin
  insert into member_auth_attempts(member_key) values (attempt_key)
    on conflict (member_key) do nothing;
  select * into attempt_row from member_auth_attempts where member_key = attempt_key for update;
  if attempt_row.window_started_at < now() - interval '15 minutes' then
    update member_auth_attempts set attempt_count = 0, window_started_at = now(), blocked_until = null
      where member_key = attempt_key;
    attempt_row.attempt_count := 0;
    attempt_row.blocked_until := null;
  end if;
  if attempt_row.blocked_until is not null and attempt_row.blocked_until > now() then
    return;
  end if;
  return query
    select m.member_no, m.name, m.card_last4 from members m
    where m.member_no = trim(p_no) and lower(m.name) = lower(trim(p_name)) and m.pin = p_pin;
  if not found then
    update member_auth_attempts
      set attempt_count = attempt_count + 1,
          blocked_until = case when attempt_count + 1 >= 5 then now() + interval '15 minutes' else null end
      where member_key = attempt_key;
  else
    delete from member_auth_attempts where member_key = attempt_key;
  end if;
end
$$;
revoke all on function verify_member(text, text, text) from public, anon, authenticated;
grant execute on function verify_member(text, text, text) to service_role;

alter table orders add column if not exists seating_area text not null default 'Clubhouse';
alter table orders add column if not exists tip_kes int not null default 0;
revoke all on public.orders from public, anon, authenticated;
grant all on public.orders to service_role;

alter table menu_items add column if not exists available boolean not null default true;

alter publication supabase_realtime add table orders;
alter publication supabase_realtime add table menu_items;

-- Official Royal Nairobi Golf Club À La Carte Menu Seed Data (159 items)
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf1','Royal Full Breakfast','Breakfast & Pastries',870,18,array['Mild']::text[],'Two eggs with toast, potatoes, baked beans, sausage, with a glass of juice, tea or coffee.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf2','B.E.S.T Breakfast','Breakfast & Pastries',505,14,array['Mild']::text[],'Bacon, eggs (any style), sausage & toast with preserves, served with tea or coffee.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf3','Full English Breakfast','Breakfast & Pastries',830,18,array['Mild']::text[],'Two eggs (any style), sausage, bacon, baked beans, mushrooms, toast & grilled tomatoes with tea/coffee & fresh juice.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf4','Eggs (Breakfast Build Up)','Breakfast & Pastries',120,8,array['Vegetarian','Mild']::text[],'Fried, boiled, scrambled, or poached eggs served with toast & preserves.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf5','Omelets (Build Up)','Breakfast & Pastries',180,10,array['Mild']::text[],'Spanish, ham, cheese, tomato, green pepper, onion, chili, or plain omelet with toast & preserves.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf6','Sautéed Mushrooms','Breakfast & Pastries',170,8,array['Vegetarian','Gluten-Free','Mild']::text[],'Fresh mushrooms sautéed with glazed onions.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf7','Breakfast Sausage (Beef / Chicken / Pork)','Breakfast & Pastries',55,6,array['Mild']::text[],'Single grilled breakfast sausage (choice of beef, chicken, or pork).',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf8','Collar Bacon','Breakfast & Pastries',250,8,array['Gluten-Free','Mild']::text[],'Crisp grilled collar bacon rashers.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf9','French Toast','Breakfast & Pastries',150,10,array['Vegetarian','Mild']::text[],'Toasted egg bread served with butter & red jam syrup.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf10','Pancakes','Breakfast & Pastries',75,10,array['Vegetarian','Mild']::text[],'Golden breakfast pancakes served with preserves.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf11','Arrow Roots / Sweet Potatoes','Breakfast & Pastries',90,10,array['Vegetarian','Gluten-Free','Mild']::text[],'Traditional boiled slices of arrow roots or sweet potatoes.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf12','Tropical Fruit Platter / Fruit Salad','Breakfast & Pastries',180,6,array['Vegetarian','Gluten-Free','Mild']::text[],'Sliced or cubed seasonal tropical fruits.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf13','Baked Beans','Breakfast & Pastries',115,5,array['Vegetarian','Gluten-Free','Mild']::text[],'Warm baked beans in tomato sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf14','Fresh Banana','Breakfast & Pastries',30,2,array['Vegetarian','Gluten-Free','Mild']::text[],'Whole ripe Kenyan highland banana.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf15','Mango / Apple / Orange','Breakfast & Pastries',60,3,array['Vegetarian','Gluten-Free','Mild']::text[],'Fresh whole or sliced seasonal fruit.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf16','Pineapple / Watermelon / Paw Paw','Breakfast & Pastries',90,4,array['Vegetarian','Gluten-Free','Mild']::text[],'Chilled fresh tropical fruit slices.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf17','Chicken Breakfast Sandwich','Breakfast & Pastries',400,12,array['Mild']::text[],'Fried chicken flakes with onions, dhania, soy, tomatoes & lettuce in toasted bread.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf18','Ham & Cheese Breakfast Sandwich','Breakfast & Pastries',460,10,array['Mild']::text[],'Ham, melted cheese, tomato slices & lettuce in toasted bread.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf19','Club Breakfast Sandwich (No Chips)','Breakfast & Pastries',460,12,array['Mild']::text[],'Ham/chicken, melted cheese, tomato slices & lettuce in toasted bread (served without chips).',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf20','Cheese & Tomato Sandwich','Breakfast & Pastries',460,10,array['Vegetarian','Mild']::text[],'Melted cheese, tomato slices & lettuce in toasted bread.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf21','Mandazi','Breakfast & Pastries',45,3,array['Vegetarian','Mild']::text[],'Freshly fried golden Kenyan mandazi.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf22','Tea Scones','Breakfast & Pastries',80,3,array['Vegetarian','Mild']::text[],'Warm freshly baked club tea scones.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf23','Croissants','Breakfast & Pastries',90,3,array['Vegetarian','Mild']::text[],'Flaky golden butter croissant.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf24','Chocolate Croissants','Breakfast & Pastries',105,3,array['Vegetarian','Mild']::text[],'Flaky pastry filled with rich dark chocolate.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf25','Danish Pastry','Breakfast & Pastries',85,3,array['Vegetarian','Mild']::text[],'Sweet layered Danish pastry.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf26','Plain Muffin','Breakfast & Pastries',115,3,array['Vegetarian','Mild']::text[],'Freshly baked classic plain muffin.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf27','Muffins (Lemon / Ginger / Plain)','Breakfast & Pastries',120,3,array['Vegetarian','Mild']::text[],'Freshly baked muffin in lemon, ginger, or plain flavor.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bf28','Queen Cakes','Breakfast & Pastries',50,3,array['Vegetarian','Mild']::text[],'Light traditional sponge queen cake.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('br1','Tea (Kenyan / Masala / Ginger / Lemon / English)','Barista, Teas & Coffees',100,5,array['Vegetarian','Gluten-Free','Mild']::text[],'Pot or mug of Kenyan, Masala, Ginger, Lemon, or English tea.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('br2','Herbal Tea','Barista, Teas & Coffees',120,5,array['Vegetarian','Gluten-Free','Mild']::text[],'Soothing herbal tea infusion.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('br3','Hot Dawa (Lemon, Ginger & Honey)','Barista, Teas & Coffees',205,5,array['Vegetarian','Gluten-Free','Mild']::text[],'Traditional Kenyan hot dawa brewed with lemon, fresh ginger, and honey.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('br4','House / Black Coffee','Barista, Teas & Coffees',100,4,array['Vegetarian','Gluten-Free']::text[],'Freshly brewed Kenyan black or house coffee.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('br5','Cappuccino (Single)','Barista, Teas & Coffees',150,5,array['Vegetarian','Gluten-Free','Mild']::text[],'Single espresso shot with steamed milk and silky foam.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('br6','Cappuccino (Double)','Barista, Teas & Coffees',300,5,array['Vegetarian','Gluten-Free']::text[],'Double espresso shot with steamed milk and foam.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('br7','Café Latte','Barista, Teas & Coffees',160,5,array['Vegetarian','Gluten-Free','Mild']::text[],'Smooth espresso topped with velvety steamed milk.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('br8','Café Mocha (Single)','Barista, Teas & Coffees',190,5,array['Vegetarian','Gluten-Free','Mild']::text[],'Espresso blended with rich chocolate and steamed milk.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('br9','Café Mocha (Double)','Barista, Teas & Coffees',380,5,array['Vegetarian','Gluten-Free']::text[],'Double shot espresso with rich chocolate and steamed milk.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('br10','Hot Chocolate','Barista, Teas & Coffees',115,5,array['Vegetarian','Gluten-Free','Mild']::text[],'Warm velvety hot chocolate.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('br11','Milk (Hot or Cold)','Barista, Teas & Coffees',95,3,array['Vegetarian','Gluten-Free','Mild']::text[],'A glass of fresh milk served hot or cold.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('br12','French Coffee','Barista, Teas & Coffees',400,6,array['Alcohol','Gluten-Free']::text[],'Liqueur, Americano, cream & syrup.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('br13','Jamaican Coffee','Barista, Teas & Coffees',400,6,array['Alcohol','Gluten-Free']::text[],'Jamaican rum, Americano, cream & syrup.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('br14','Irish Coffee','Barista, Teas & Coffees',400,6,array['Alcohol','Gluten-Free']::text[],'Irish whisky, Americano, cream & syrup.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('br15','Russian Coffee','Barista, Teas & Coffees',400,6,array['Alcohol','Gluten-Free']::text[],'Vodka, Americano, cream & syrup.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j1','Fresh Passion Juice (500ml)','Fresh Juices, Shakes & Smoothies',150,4,array['Vegetarian','Gluten-Free','Mild']::text[],'500ml freshly pressed Kenyan passionfruit juice.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j2','Fresh Mango Juice (500ml)','Fresh Juices, Shakes & Smoothies',150,4,array['Vegetarian','Gluten-Free','Mild']::text[],'500ml fresh ripe Kenyan mango juice.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j3','Pineapple Mint Juice (500ml)','Fresh Juices, Shakes & Smoothies',150,4,array['Vegetarian','Gluten-Free','Mild']::text[],'500ml fresh pineapple juice blended with garden mint.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j4','Fresh Pineapple Juice (500ml)','Fresh Juices, Shakes & Smoothies',150,4,array['Vegetarian','Gluten-Free','Mild']::text[],'500ml chilled fresh pineapple juice.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j5','Orange Plain Juice (500ml)','Fresh Juices, Shakes & Smoothies',150,4,array['Vegetarian','Gluten-Free','Mild']::text[],'500ml freshly squeezed orange juice.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j6','Orange, Coconut & Pineapple Juice (500ml)','Fresh Juices, Shakes & Smoothies',150,4,array['Vegetarian','Gluten-Free','Mild']::text[],'500ml tropical blend of orange, coconut, and pineapple.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j7','Tropical / Cocktail Juice (500ml)','Fresh Juices, Shakes & Smoothies',150,4,array['Vegetarian','Gluten-Free','Mild']::text[],'500ml house tropical fruit cocktail juice.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j8','Ukwaju Juice (500ml)','Fresh Juices, Shakes & Smoothies',150,4,array['Vegetarian','Gluten-Free','Mild']::text[],'500ml chilled coastal tamarind ukwaju juice.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j9','Mkombero Juice (500ml)','Fresh Juices, Shakes & Smoothies',150,4,array['Vegetarian','Gluten-Free','Mild']::text[],'500ml traditional Kenyan mkombero refresher.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j10','Watermelon Juice (500ml)','Fresh Juices, Shakes & Smoothies',150,4,array['Vegetarian','Gluten-Free','Mild']::text[],'500ml freshly pressed chilled watermelon juice.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j11','Sugarcane Juice (500ml)','Fresh Juices, Shakes & Smoothies',150,4,array['Vegetarian','Gluten-Free','Mild']::text[],'500ml freshly pressed sugarcane juice.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j12','Royal Banana Mint Smoothie','Fresh Juices, Shakes & Smoothies',425,5,array['Vegetarian','Gluten-Free','Mild']::text[],'Thick creamy banana and fresh mint smoothie.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j13','Vanilla Smoothie','Fresh Juices, Shakes & Smoothies',430,5,array['Vegetarian','Gluten-Free','Mild']::text[],'Chilled vanilla yogurt smoothie.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j14','Garden Smoothie','Fresh Juices, Shakes & Smoothies',430,5,array['Vegetarian','Gluten-Free','Mild']::text[],'Refreshing garden fruit & greens smoothie.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j15','Tee Off Smoothie','Fresh Juices, Shakes & Smoothies',430,5,array['Vegetarian','Gluten-Free','Mild']::text[],'Signature golfer''s energy smoothie.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('j16','Milkshake','Fresh Juices, Shakes & Smoothies',170,5,array['Vegetarian','Gluten-Free','Mild']::text[],'Classic thick chilled milkshake.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb1','Soup of the Day','Starters, Salads & Bar Bitings',345,10,array['Mild']::text[],'Chef''s choice of soup served with homemade bread rolls & butter.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb2','Mixed Garden Salad','Starters, Salads & Bar Bitings',345,8,array['Vegetarian','Mild']::text[],'Crisp tossed green salad with lettuce, carrots, tomatoes, cucumber, onions & croutons.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb3','Greek Salad','Starters, Salads & Bar Bitings',380,10,array['Vegetarian','Gluten-Free','Mild']::text[],'Sliced cucumber, tomatoes, green bell peppers, red onion, black olives & feta cheese.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb4','Chef Salad','Starters, Salads & Bar Bitings',480,12,array['Gluten-Free','Mild']::text[],'Cucumber, shredded lettuce, carrots, onions, grilled beef steaks, chicken, ham, feta cheese & boiled eggs.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb5','Chicken Wings (Dry Fry / Chinese / Poussin)','Starters, Salads & Bar Bitings',400,15,array['Spicy']::text[],'Served dry fry, Chinese style, or in tangy Poussin sauce with chips, sautéed potatoes, ugali, or roast potatoes.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb6','Fried / Lollipops Chicken Wings','Starters, Salads & Bar Bitings',505,15,array['Mild']::text[],'Breadcrumbed chicken wings deep-fried golden brown with sweet & sour sauce and chips.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb7','Poussin / Chinese Chicken Wings (Bar)','Starters, Salads & Bar Bitings',505,15,array['Spicy']::text[],'Deep-fried chicken wings glazed in Poussin or Chinese sweet & sour sauce with chips.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb8','Beef / Chicken Bites','Starters, Salads & Bar Bitings',650,15,array['Mild']::text[],'Fried cubes of beef or chicken with onions, garlic, green pepper, soy, oyster & concasse with chips.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb9','Fish Fingers','Starters, Salads & Bar Bitings',505,12,array['Mild']::text[],'Breadcrumbed fish fingers deep-fried golden brown with tartar sauce and chips/ugali.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb10','Chicken Nuggets','Starters, Salads & Bar Bitings',780,14,array['Mild']::text[],'Batter-coated chicken cubes deep-fried golden brown with sweet & sour sauce and chips.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb11','Meat Samosas (Beef / Mutton / Chicken Pair)','Starters, Salads & Bar Bitings',100,8,array['Mild']::text[],'Pair of crispy hand-folded meat samosas (2 pcs).',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb12','Vegetable Samosas (Pair)','Starters, Salads & Bar Bitings',100,8,array['Vegetarian','Mild']::text[],'Pair of crispy samosas stuffed with spiced seasonal vegetables & chilis (2 pcs).',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb13','Maru Potato Bhajia','Starters, Salads & Bar Bitings',280,10,array['Vegetarian','Gluten-Free','Mild']::text[],'Potato slices coated with gram flour & Indian spices, deep-fried with vegetable chutney.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb14','Masala Chips','Starters, Salads & Bar Bitings',200,10,array['Vegetarian','Spicy','Gluten-Free']::text[],'French fries tossed in spicy Indian masala sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb15','Poussin Chips','Starters, Salads & Bar Bitings',230,10,array['Vegetarian','Spicy','Gluten-Free']::text[],'Double-fried chips tossed in tangy Poussin sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb16','Plain Chips','Starters, Salads & Bar Bitings',135,8,array['Vegetarian','Gluten-Free','Mild']::text[],'Crispy golden French fries.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb17','Royal Choma Sausages','Starters, Salads & Bar Bitings',230,10,array['Mild']::text[],'Sliced choma sausages fried with onions, soy & oyster dressing.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb18','Royal Fried Sausages','Starters, Salads & Bar Bitings',330,10,array['Mild']::text[],'Chicken, beef, or pork sausages fried with glazed onions, tomato sauce & oyster dressing.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('bb19','Honey Glazed Pork Spare Ribs','Starters, Salads & Bar Bitings',745,20,array['Gluten-Free','Mild']::text[],'Tender pork spare ribs glazed with honey, served with chips, roast/sautéed potatoes, or ugali.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc1','Chicken Stroganoff','Mains: Chicken, Meat & Fish',500,18,array['Mild']::text[],'Boneless chicken strips in creamy mushroom, onion & bell pepper sauce with accompaniment.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc2','Chicken Stir Fry','Mains: Chicken, Meat & Fish',640,16,array['Mild']::text[],'Boneless chicken strips tossed with vegetables in tangy ginger-garlic, dark soy & oyster sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc3','Chicken Schezwan','Mains: Chicken, Meat & Fish',575,16,array['Spicy']::text[],'Boneless chicken strips with capsicums, carrots & onions in fiery Schezwan sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc4','Chicken Curry / Masala (Main)','Mains: Chicken, Meat & Fish',690,20,array['Spicy']::text[],'Spiced chicken masala curry served with vegetables & accompaniment of choice.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc5','Full Chicken Masala','Mains: Chicken, Meat & Fish',1670,28,array['Spicy']::text[],'Whole chicken simmered in rich masala gravy with vegetables & accompaniment.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc6','Pan Seared / Roasted / Dry Fry / Maryland / Schezwan Chicken (Full)','Mains: Chicken, Meat & Fish',1320,28,array['Gluten-Free']::text[],'Full chicken prepared to your style with ugali, chips, potatoes, or rice & vegetables.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc7','Pan Seared / Roasted / Dry Fry / Maryland / Schezwan Chicken (Half)','Mains: Chicken, Meat & Fish',720,22,array['Gluten-Free']::text[],'Half chicken prepared to your style with accompaniment of choice.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc8','Pan Seared / Roasted / Dry Fry / Maryland / Schezwan Chicken (Quarter)','Mains: Chicken, Meat & Fish',575,18,array['Gluten-Free']::text[],'Quarter chicken prepared to your style with accompaniment of choice.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc9','Royal Chicken (Full)','Mains: Chicken, Meat & Fish',1500,28,array['Gluten-Free']::text[],'Full chicken done to your taste with onions, tomatoes, capsicum & tomato sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc10','Royal Chicken (Half)','Mains: Chicken, Meat & Fish',800,22,array['Gluten-Free']::text[],'Half chicken done to your taste with onions, tomatoes & capsicum.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc11','Kienyeji Chicken (Full)','Mains: Chicken, Meat & Fish',1955,35,array['Gluten-Free','Mild']::text[],'Full traditional free-range kienyeji chicken done to your likeness.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc12','Kienyeji Chicken (Half)','Mains: Chicken, Meat & Fish',1035,28,array['Gluten-Free','Mild']::text[],'Half traditional free-range kienyeji chicken done to your likeness.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc13','Molo Lamb Chops','Mains: Chicken, Meat & Fish',920,22,array['Gluten-Free','Mild']::text[],'Grilled Molo lamb chops to your liking served with mint sauce & accompaniment.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc14','Fillet Steak Kawaida','Mains: Chicken, Meat & Fish',865,20,array['Gluten-Free','Mild']::text[],'Grilled thin slices of beef fillet steak served with sauce & accompaniment of choice.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc15','Glazed Pork Chops','Mains: Chicken, Meat & Fish',760,20,array['Gluten-Free','Mild']::text[],'Grilled tender honey-glazed pork chops served with apple sauce & accompaniment.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc16','Prime Sirloin Steak','Mains: Chicken, Meat & Fish',1035,22,array['Gluten-Free','Mild']::text[],'Highland beef sirloin steak grilled to your taste with mushroom, pepper, apple, or mint sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc17','Beef Stir Fry','Mains: Chicken, Meat & Fish',550,16,array['Mild']::text[],'Beef strips tossed with vegetables in tangy ginger-garlic, dark soy & oyster sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc18','Mediterranean Fish','Mains: Chicken, Meat & Fish',805,18,array['Mild']::text[],'Deep-fried fish fillet cubes tossed with onions, green pepper & tomatoes in creamy sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc19','Grilled Fillet of Nile Perch','Mains: Chicken, Meat & Fish',750,20,array['Gluten-Free','Mild']::text[],'Nile perch fillet grilled to doneness served with tartar sauce & accompaniment.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc20','Whole Lake Victoria Tilapia','Mains: Chicken, Meat & Fish',760,25,array['Gluten-Free','Mild']::text[],'Fresh Lake Victoria whole tilapia done to your taste with accompaniment.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('mc21','Classic / English Fish & Chips','Mains: Chicken, Meat & Fish',805,18,array['Mild']::text[],'Beer-battered fried Nile perch fillet with tartar sauce & accompaniment.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pl1','Royal Full Platter','Platters, BBQ & Koroga Specials',1840,25,array['Spicy']::text[],'1/2 Chicken, 4 Choma Sausages, 2 Fish Bhajia, 4 Beef Samosas, Chips, Kachumbari & Chutney.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pl2','Royal Four Ball Platter','Platters, BBQ & Koroga Specials',1600,22,array['Spicy']::text[],'1/4 Chicken, 2 Choma Sausages, Fish Bhajia, 4 Beef Samosas, Chips, Kachumbari & Chutney.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pl3','Pork Kata Kata (1/2kg)','Platters, BBQ & Koroga Specials',920,22,array['Mild']::text[],'Dry-fry strips of pork fillet with onions & dhania in soy and oyster sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pl4','Pork Kata Kata (1kg)','Platters, BBQ & Koroga Specials',1670,28,array['Mild']::text[],'1kg dry-fry strips of pork fillet with onions, dhania & accompaniment.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pl5','Beef Kata Kata (1/2kg)','Platters, BBQ & Koroga Specials',1270,22,array['Mild']::text[],'Dry-fry strips of beef fillet with onions & dhania in soy and oyster sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pl6','Beef Kata Kata (1kg)','Platters, BBQ & Koroga Specials',2300,28,array['Mild']::text[],'1kg dry-fry strips of beef fillet with onions, dhania & accompaniment.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pl7','Mbuzi Choma (1/2kg)','Platters, BBQ & Koroga Specials',635,25,array['Gluten-Free','Mild']::text[],'Char-roasted goat served with kachumbari, ugali, chips, or sautéed potatoes.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pl8','Mbuzi Choma (1kg)','Platters, BBQ & Koroga Specials',1265,30,array['Gluten-Free','Mild']::text[],'1kg char-roasted goat served with kachumbari & accompaniment.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pl9','Chicken Choma (Full)','Platters, BBQ & Koroga Specials',1495,28,array['Gluten-Free','Mild']::text[],'Whole charcoal-roasted chicken served with kachumbari & accompaniment.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pl10','Chicken Choma (1/2)','Platters, BBQ & Koroga Specials',780,22,array['Gluten-Free','Mild']::text[],'Half charcoal-roasted chicken served with kachumbari & accompaniment.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pl11','Chicken Choma (1/4)','Platters, BBQ & Koroga Specials',575,18,array['Gluten-Free','Mild']::text[],'Quarter charcoal-roasted chicken served with kachumbari & accompaniment.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pl12','Koroga Whole Capon (plus Acc.)','Platters, BBQ & Koroga Specials',2000,35,array['Gluten-Free']::text[],'Whole capon prepared Koroga-style with traditional accompaniments.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pl13','Koroga Road Runner (plus Acc.)','Platters, BBQ & Koroga Specials',2500,40,array['Gluten-Free']::text[],'Traditional free-range road runner chicken Koroga with accompaniments.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pl14','Koroga Mutton Chops','Platters, BBQ & Koroga Specials',2000,35,array['Gluten-Free']::text[],'Tender mutton chops prepared Koroga-style with accompaniments.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pl15','Koroga Kheema Matta (Peas)','Platters, BBQ & Koroga Specials',2000,30,array['Gluten-Free']::text[],'Minced mutton & green peas Koroga-style with accompaniments.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in1','Butter Chicken','Indian Corner (Veg & Non-Veg)',750,20,array['Mild','Gluten-Free']::text[],'Char-grilled chicken simmered in creamy tomato & cashew butter gravy, served with rice/naan/roti.',true);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in2','Chicken Tikka (Breast / Leg)','Indian Corner (Veg & Non-Veg)',750,20,array['Spicy','Gluten-Free']::text[],'Marinated tandoori-roasted chicken breast or leg with vegetables & accompaniment.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in3','Chicken Masala / Curry','Indian Corner (Veg & Non-Veg)',700,20,array['Spicy','Gluten-Free']::text[],'Spiced Indian chicken curry served with rice, naan, or roti.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in4','Chicken Pilau','Indian Corner (Veg & Non-Veg)',700,20,array['Mild','Gluten-Free']::text[],'Aromatic spiced basmati chicken pilau.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in5','Mutton Curry','Indian Corner (Veg & Non-Veg)',700,22,array['Spicy','Gluten-Free']::text[],'Slow-simmered traditional Indian mutton curry.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in6','Kheema Matta (Peas)','Indian Corner (Veg & Non-Veg)',700,20,array['Spicy','Gluten-Free']::text[],'Spiced minced mutton cooked with green peas.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in7','Mutton Korma','Indian Corner (Veg & Non-Veg)',700,22,array['Mild','Gluten-Free']::text[],'Rich aromatic mutton korma curry.',true);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in8','Fish Masala','Indian Corner (Veg & Non-Veg)',700,20,array['Spicy','Gluten-Free']::text[],'Fresh fish fillet simmered in spiced Indian masala gravy.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in9','Tower Fish Masala','Indian Corner (Veg & Non-Veg)',700,20,array['Spicy','Gluten-Free']::text[],'Signature Tower Fish Masala served with rice, naan, or roti.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in10','Mixed Veg Curry','Indian Corner (Veg & Non-Veg)',600,16,array['Vegetarian','Gluten-Free','Mild']::text[],'Seasonal garden vegetables in spiced curry sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in11','Aloo Veg Curry','Indian Corner (Veg & Non-Veg)',650,16,array['Vegetarian','Gluten-Free','Mild']::text[],'Potatoes and seasonal vegetables cooked in Indian spices.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in12','Daal Makai','Indian Corner (Veg & Non-Veg)',600,16,array['Vegetarian','Gluten-Free','Mild']::text[],'Creamy slow-cooked spiced lentils.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in13','Paneer Masala','Indian Corner (Veg & Non-Veg)',650,18,array['Vegetarian','Gluten-Free','Mild']::text[],'Cottage cheese cubes simmered in rich tomato-cashew masala.',true);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in14','Paneer Makhani','Indian Corner (Veg & Non-Veg)',650,18,array['Vegetarian','Gluten-Free','Mild']::text[],'Cottage cheese in velvety butter-tomato makhani sauce.',true);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in15','Chilly Chicken','Indian Corner (Veg & Non-Veg)',550,15,array['Spicy']::text[],'Crispy chicken tossed in spicy chili-garlic Indo-Chinese sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in16','Chilly Paneer','Indian Corner (Veg & Non-Veg)',450,15,array['Vegetarian','Spicy']::text[],'Crispy paneer cubes tossed in chili-garlic sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in17','Mutton Kebab','Indian Corner (Veg & Non-Veg)',400,15,array['Spicy','Gluten-Free']::text[],'Spiced minced mutton skewers grilled to perfection.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in18','Tandoori Chicken Wings','Indian Corner (Veg & Non-Veg)',550,16,array['Spicy','Gluten-Free']::text[],'Smoky tandoori-marinated chicken wings.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in19','Mutton Samosa (2 pcs)','Indian Corner (Veg & Non-Veg)',100,8,array['Mild']::text[],'Pair of spiced mutton samosas.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in20','Chicken Samosa (2 pcs)','Indian Corner (Veg & Non-Veg)',100,8,array['Mild']::text[],'Pair of spiced chicken samosas.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('in21','Paneer Samosa (2 pcs)','Indian Corner (Veg & Non-Veg)',100,8,array['Vegetarian','Mild']::text[],'Pair of spiced paneer samosas.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pb1','Margherita Pizza','Pizzas, Burgers, Sandwiches & Pasta',690,16,array['Vegetarian','Mild']::text[],'Tomato concasse topped with mozzarella cheese, black olives & oregano baked in oven.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pb2','Hawaiian Pizza','Pizzas, Burgers, Sandwiches & Pasta',860,18,array['Mild']::text[],'Chicken/bacon, tomato concasse & pineapple topped with mozzarella cheese & oregano.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pb3','Mexican Pizza','Pizzas, Burgers, Sandwiches & Pasta',800,18,array['Spicy']::text[],'Minced meat, tomato concasse, bell peppers, chilies & mozzarella baked in oven.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pb4','Meaty / Fiesta Pizza','Pizzas, Burgers, Sandwiches & Pasta',880,18,array['Mild']::text[],'Beef, ham, chicken, tomato concasse & fresh basil topped with mozzarella cheese.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pb5','Indiana Pizza','Pizzas, Burgers, Sandwiches & Pasta',750,18,array['Vegetarian','Spicy']::text[],'Tomato concasse, mozzarella, black olives, mushroom, chilis & oregano.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pb6','House Burger (Chicken / Beef / Veg)','Pizzas, Burgers, Sandwiches & Pasta',400,16,array['Mild']::text[],'Grilled patty of choice on toasted bun with lettuce & tomatoes, served with fries & salad.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pb7','Royal Burger','Pizzas, Burgers, Sandwiches & Pasta',805,18,array['Mild']::text[],'Grilled patty topped with crispy bacon & melted cheese, served with fries & salad.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pb8','Club Sandwich (Panini + Fries)','Pizzas, Burgers, Sandwiches & Pasta',460,14,array['Mild']::text[],'Boneless chicken, grilled beef, cheese & eggs with tomato, lettuce & mayo in panini bread + fries.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pb9','Chicken, Ham, Cheese & Tomato Panini','Pizzas, Burgers, Sandwiches & Pasta',400,12,array['Mild']::text[],'Panini sandwich grilled to your likeness, served with French fries & salad.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pb10','Pasta Carbonara (Spaghetti / Penne)','Pizzas, Burgers, Sandwiches & Pasta',550,15,array['Mild']::text[],'Spaghetti or penne tossed in egg yolks, cheese, smoked bacon & cream.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pb11','Pasta Arrabiatta (Spaghetti / Penne)','Pizzas, Burgers, Sandwiches & Pasta',450,14,array['Vegetarian','Spicy']::text[],'Spaghetti or penne tossed in fiery chili tomato sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pb12','Pasta Bolognaise (Spaghetti / Penne)','Pizzas, Burgers, Sandwiches & Pasta',550,15,array['Mild']::text[],'Spaghetti or penne tossed in rich meaty Bolognaise sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pb13','Vegetable Stir Fry','Pizzas, Burgers, Sandwiches & Pasta',575,14,array['Vegetarian','Mild']::text[],'Seasonal vegetables cooked in tangy ginger-garlic, soy & oyster sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('pb14','Vegetable Chow Mein','Pizzas, Burgers, Sandwiches & Pasta',575,15,array['Vegetarian','Mild']::text[],'Chinese noodles and crisp vegetables wok-tossed to perfection.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('ac1','Potatoes (Chips / Sautée / Mashed / Roast)','Accompaniments & Sweet Treats',135,10,array['Vegetarian','Gluten-Free','Mild']::text[],'Choice of chips, sautéed, mashed, or roast potatoes.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('ac2','Potato Wedges','Accompaniments & Sweet Treats',135,10,array['Vegetarian','Gluten-Free','Mild']::text[],'Golden seasoned potato wedges.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('ac3','Steamed Rice / Naan / Roti','Accompaniments & Sweet Treats',135,8,array['Vegetarian','Mild']::text[],'Choice of steamed basmati rice, naan, or tandoori roti.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('ac4','Ugali','Accompaniments & Sweet Treats',70,8,array['Vegetarian','Gluten-Free','Mild']::text[],'Traditional Kenyan white ugali.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('ac5','Chapati','Accompaniments & Sweet Treats',100,8,array['Vegetarian','Mild']::text[],'Soft layered Kenyan chapati.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('ac6','Vegetables (Spinach / Cabbage)','Accompaniments & Sweet Treats',100,8,array['Vegetarian','Gluten-Free','Mild']::text[],'Sautéed garden spinach or cabbage.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('ac7','Mixed Vegetable Side','Accompaniments & Sweet Treats',200,8,array['Vegetarian','Gluten-Free','Mild']::text[],'Steamed and sautéed seasonal mixed vegetables.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('ac8','Fruit Salad / Cuts','Accompaniments & Sweet Treats',225,6,array['Vegetarian','Gluten-Free','Mild']::text[],'Diced or sliced seasonal mixed fruits.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('ac9','Ice Cream Delights','Accompaniments & Sweet Treats',150,5,array['Vegetarian','Gluten-Free','Mild']::text[],'Three scoops of your favorite ice cream topped with chocolate sauce.',false);
insert into menu_items(id,name,category,price,prep_min,tags,description,nuts) values ('ac10','Banana Split','Accompaniments & Sweet Treats',300,6,array['Vegetarian','Gluten-Free','Mild']::text[],'Hard ripe banana split in half, topped with ice cream & chocolate sauce.',false);

-- Official RNGC Deals & Packages
insert into deals(id,name,description,price,was,serves,options) values ('deal-fourball','Royal Four Ball Platter Special','1/4 Chicken, 2 Choma Sausages, Fish Bhajia, 4 Beef Samosas, Chips, Kachumbari & Chutney plus 4 Fresh 500ml Juices.',2000,2200,4,'[{"key": "Juice Selection (4x 500ml)", "choices": ["Fresh Passion", "Mango", "Pineapple Mint", "Mixed Tropical"]}, {"key": "Chicken Style", "choices": ["Choma", "Dry Fry", "Poussin"]}]'::jsonb);
insert into deals(id,name,description,price,was,serves,options) values ('deal-koroga','Weekend Koroga & Choma Group Package','Your choice of Koroga Whole Capon or Mutton Chops paired with 1/2kg Mbuzi Choma, Kachumbari & Ugali/Chips. Serves 4-6.',2450,2770,5,'[{"key": "Koroga Main", "choices": ["Koroga Whole Capon", "Koroga Mutton Chops", "Koroga Kheema Matta"]}, {"key": "Accompaniment", "choices": ["Ugali & Kachumbari", "Saut\u00e9ed Potatoes & Greens", "Chips & Chapati"]}]'::jsonb);
insert into deals(id,name,description,price,was,serves,options) values ('deal-birthday','Birthday Celebration Package','Celebration cake, welcome juices/dawas, and 2x Royal Full Platters for 6 guests.',5500,6400,6,'[{"key": "Cake", "choices": ["Chocolate", "Vanilla", "Red Velvet"]}, {"key": "Welcome Drinks", "choices": ["Fresh Passion & Mint", "Hot/Iced Kenyan Dawa"]}, {"key": "Message", "text": true}]'::jsonb);

-- Demo Member
insert into members(member_no,name,pin,card_last4) values ('1682','Andrew','1234','4417') on conflict (member_no) do nothing;

-- Waiter Call Pings
create table if not exists waiter_calls(
  id uuid primary key default gen_random_uuid(),
  seating_area text not null default 'Clubhouse',
  table_no int not null,
  note text default 'Assistance requested',
  resolved boolean not null default false,
  created_at timestamptz default now()
);
alter table waiter_calls enable row level security;
drop policy if exists "waiter_calls insert" on waiter_calls;
drop policy if exists "waiter_calls select" on waiter_calls;
drop policy if exists "waiter_calls update" on waiter_calls;
revoke all on public.waiter_calls from public, anon, authenticated;
grant all on public.waiter_calls to service_role;
alter publication supabase_realtime add table waiter_calls;

-- Guest Service Ratings & Reviews
create table if not exists service_reviews(
  id uuid primary key default gen_random_uuid(),
  order_id text,
  seating_area text not null default 'Clubhouse',
  table_no int not null default 6,
  rating int not null check (rating >= 1 and rating <= 5),
  comment text default '',
  created_at timestamptz default now()
);
alter table service_reviews enable row level security;
create policy "reviews select" on service_reviews for select using (true);
create policy "reviews insert" on service_reviews for insert with check (true);
grant select, insert on public.service_reviews to anon, authenticated;
alter publication supabase_realtime add table service_reviews;

-- Server-Only Settings (Staff password hash & OTP — zero public RLS policies)
create table if not exists app_settings(
  key text primary key,
  value text not null,
  updated_at timestamptz default now()
);
alter table app_settings enable row level security;

-- Table Reservations
create table if not exists reservations(
  id uuid primary key default gen_random_uuid(),
  reference text not null,
  meal_period text not null default 'Lunch',
  reserve_date text not null,
  reserve_time text not null,
  guests int not null default 2,
  seating_area text not null default 'Clubhouse',
  guest_name text not null,
  phone text default '',
  member_no text,
  notes text default '',
  confirmation_hash text,
  confirmation_attempts int not null default 0,
  confirmation_expires_at timestamptz,
  status text not null default 'Pending',
  created_at timestamptz default now()
);
alter table reservations add column if not exists confirmation_hash text;
alter table reservations add column if not exists confirmation_attempts int not null default 0;
alter table reservations add column if not exists confirmation_expires_at timestamptz;
alter table reservations enable row level security;
drop policy if exists "reservations select" on reservations;
drop policy if exists "reservations insert" on reservations;
drop policy if exists "reservations update" on reservations;
revoke all on public.reservations from public, anon, authenticated;
grant all on public.reservations to service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'reservations'
  ) then
    alter publication supabase_realtime add table reservations;
  end if;
end $$;
