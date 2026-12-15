from pydantic import BaseModel, Field


class SwiggyStatusOut(BaseModel):
    connected: bool


class SwiggyConnectIn(BaseModel):
    # Where on this site to send the customer after Swiggy sign-in (a path, never a full URL).
    return_to: str = Field(default="/", max_length=300)


class SwiggyConnectOut(BaseModel):
    authorize_url: str


class SwiggyCallbackIn(BaseModel):
    code: str = Field(min_length=1, max_length=2000)
    state: str = Field(min_length=1, max_length=200)


class SwiggyCallbackOut(BaseModel):
    return_to: str


class SwiggyAddressOut(BaseModel):
    id: str
    line: str
    label: str | None


class SwiggyAddressesOut(BaseModel):
    addresses: list[SwiggyAddressOut]
    default_address_id: str | None
    has_more: bool


class SwiggyRestaurantOut(BaseModel):
    id: str
    name: str
    cuisines: list[str]
    area: str | None
    rating: float | None
    delivery_time: str | None
    open: bool
    image_url: str | None


class SwiggyRestaurantsOut(BaseModel):
    restaurants: list[SwiggyRestaurantOut]


class SwiggyDishOut(BaseModel):
    id: str
    name: str
    description: str | None
    price_paise: int | None
    in_stock: bool
    is_veg: bool | None
    # Dishes with sizes or add-ons can't be added here yet; the customer is told so.
    customisable: bool
    image_url: str | None


class SwiggyCategoryOut(BaseModel):
    title: str
    items: list[SwiggyDishOut]
    more_on_swiggy: bool


class SwiggyMenuOut(BaseModel):
    restaurant_id: str
    restaurant_name: str
    open: bool
    categories: list[SwiggyCategoryOut]
    page: int
    has_more: bool


class SwiggyCartLineIn(BaseModel):
    menu_item_id: str = Field(min_length=1, max_length=100)
    quantity: int = Field(ge=1, le=20)


class SwiggyCartIn(BaseModel):
    address_id: str = Field(min_length=1, max_length=100)
    restaurant_id: str = Field(min_length=1, max_length=100)
    restaurant_name: str = Field(min_length=1, max_length=200)
    # The whole cart, not a change: Swiggy replaces what was there. Empty clears it.
    items: list[SwiggyCartLineIn] = Field(max_length=40)


class SwiggyCartLineOut(BaseModel):
    menu_item_id: str
    name: str
    quantity: int
    total_paise: int
    in_stock: bool


class SwiggyCartOut(BaseModel):
    restaurant_id: str | None
    restaurant_name: str | None
    items: list[SwiggyCartLineOut]
    item_total_paise: int
    delivery_paise: int
    taxes_paise: int
    to_pay_paise: int
    # Orders placed from here are cash on delivery, up to max_order_paise.
    cash_available: bool
    max_order_paise: int
    can_order: bool


class SwiggyOrderIn(BaseModel):
    address_id: str = Field(min_length=1, max_length=100)
    # The total the customer saw and agreed to. The order is refused if Swiggy's total moved.
    confirmed_to_pay_paise: int = Field(gt=0)


class SwiggyOrderOut(BaseModel):
    order_id: str
    status: str
    restaurant_name: str | None
    total_paise: int | None
    eta: str | None
    track_url: str


class SwiggyTrackOut(BaseModel):
    order_id: str
    status: str
    title: str | None
    subtitle: str | None
    eta: str | None
    track_url: str
