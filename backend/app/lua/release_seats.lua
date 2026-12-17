-- KEYS: list of seat hold keys (hold:{event_id}:{event_seat_id})
-- ARGV[1]: expected owner token (user_id:booking_id)

local released = 0
for i = 1, #KEYS do
    if redis.call("GET", KEYS[i]) == ARGV[1] then
        redis.call("DEL", KEYS[i])
        released = released + 1
    end
end

return released