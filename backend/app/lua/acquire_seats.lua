-- KEYS: list of seat hold keys (hold:{event_id}:{event_seat_id})
-- ARGV[1]: owner token (user_id:booking_id)
-- ARGV[2]: TTL in seconds (e.g., 600)

for i = 1, #KEYS do
    if redis.call("EXISTS", KEYS[i]) == 1 then
        return {0, KEYS[i]}
    end
end

local ttl = tonumber(ARGV[2])
for i = 1, #KEYS do
    redis.call("SET", KEYS[i], ARGV[1], "EX", ttl)
end

return {1, "OK"}