create table if not exists riders.rider_profiles (
  user_id uuid primary key references riders.users(id) on delete cascade,
  status text not null default '' check (char_length(status)<=100),
  avatar text check (avatar is null or (octet_length(avatar)<=16384 and avatar ~ '^[A-Za-z0-9+/]+={0,2}$'))
);
