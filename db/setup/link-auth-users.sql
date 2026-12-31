-- Run after adding account users in Supabase Auth and the matching profile
-- records in public.students/public.teachers. Email is the shared identifier.

UPDATE public.students AS s
SET auth_user_id = u.id
FROM auth.users AS u
WHERE lower(u.email) = lower(s.university_email)
  AND s.auth_user_id IS DISTINCT FROM u.id;

UPDATE public.teachers AS t
SET auth_user_id = u.id
FROM auth.users AS u
WHERE lower(u.email) = lower(t.university_email)
  AND t.auth_user_id IS DISTINCT FROM u.id;

DO $$
DECLARE
  admin_email text := 'replace-with-admin-email@example.edu';
  admin_user_id uuid;
BEGIN
  IF admin_email = 'replace-with-admin-email@example.edu' THEN
    RAISE EXCEPTION 'Set admin_email in db/setup/link-auth-users.sql before running it';
  END IF;

  SELECT id INTO admin_user_id
  FROM auth.users
  WHERE lower(email) = lower(admin_email);

  IF admin_user_id IS NULL THEN
    RAISE EXCEPTION 'No Supabase Auth user found for admin email %', admin_email;
  END IF;

  INSERT INTO public.app_user_roles (auth_user_id, role)
  VALUES (admin_user_id, 'admin')
  ON CONFLICT (auth_user_id) DO UPDATE SET role = EXCLUDED.role;
END;
$$;
