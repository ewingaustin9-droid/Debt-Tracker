-- First create both logins: Authentication > Users > Add user (tick "Auto confirm user").
-- Then replace the two example emails below (first yours, then your brother's) and run this once.
-- debtor = the person who owes. creditor = the person who is owed.

insert into public.members (id, name, role)
select id, 'Viado Vagabundo Violator', 'debtor' from auth.users where email = 'person-one@example.com';

insert into public.members (id, name, role)
select id, 'Mister Marica Moneybags', 'creditor' from auth.users where email = 'person-two@example.com';

select name, role from public.members;  -- should list two people
