-- ===========================================================================
-- 016: two more waste streams, requested with photo recognition (FR-3.6):
--   paper_cardboard  boxes, newspaper, office paper, egg trays
--   glass_metal      bottles, jars, cans, tins, foil trays, scrap metal
--
-- ALTER TYPE ... ADD VALUE is allowed inside a transaction, but the new
-- labels cannot be used as enum literals until it commits. Everything below
-- therefore compares p_type::text, so this file runs in one go (Supabase
-- SQL Editor or the test harness).
-- ===========================================================================

alter type public.waste_type add value if not exists 'paper_cardboard';
alter type public.waste_type add value if not exists 'glass_metal';

-- Kilogram conversion for impact (FR-10.2). Mirrors src/lib/impact/conversion.ts.
--   item: food 0.4, plastic 0.05, paper 0.2 (a box or bundle), glass/metal 0.25 (a bottle or tin), else 0.5
--   bag:  plastic 2, paper 3, else 5
create or replace function public.quantity_to_kg(p_value numeric, p_unit public.quantity_unit, p_type public.waste_type)
returns numeric
language sql
immutable
parallel safe
set search_path = ''
as $$
  select round(p_value * case p_unit
    when 'kg' then 1
    when 'litre' then case when p_type::text = 'energy_feedstock' then 0.92 else 1 end
    when 'item' then case p_type::text
      when 'edible_food' then 0.4
      when 'plastic_recyclable' then 0.05
      when 'paper_cardboard' then 0.2
      when 'glass_metal' then 0.25
      else 0.5 end
    when 'bag' then case p_type::text
      when 'plastic_recyclable' then 2
      when 'paper_cardboard' then 3
      else 5 end
  end, 2);
$$;
